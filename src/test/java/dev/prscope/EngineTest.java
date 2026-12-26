package dev.prscope;

import java.nio.file.*;
import java.util.*;
import static dev.prscope.Analyzer.*;
import static dev.prscope.Snapshot.git;

/** No external test libraries. Failing assertions always return a non-zero status. */
public final class EngineTest {
    private static int count;
    static void check(boolean result, String message) {
        if (!result) throw new AssertionError(message);
        System.out.println("PASS "+(++count)+"   "+message);
    }
    static Index parse(String code) throws Exception {
        return index(Map.of("A.java",code));
    }
    static void graph() throws Exception {
        String src="class A { int f(int x){return x;} long f(long x){return x;} int g(){return f(1);} long h(){return f(1L);} int outer(){return g();} }";
        var a=parse(src);var b=parse(src.replaceFirst("return x;","return x+1;"));
        var change=compare(a,b);
        check(change.changed().equals(List.of("A#f(int)")),"resolves overloaded methods");
        check(change.depth().get("A#outer()")==2 && !change.depth().containsKey("A#h()"),"finds transitive callers without matching another overload");
        check(compare(a,parse("// comment\n"+src)).changed().isEmpty(),"ignores formatting and ordinary comments");
        check(compare(a,parse(src.replace("int outer(){return g();}",""))).changed().contains("A#outer()"),"reports removed methods");
        var cycle="class A { int x(){return y();} int y(){return x();} }";
        var impact=compare(parse(cycle),parse(cycle.replace("return x()","return x()+1")));
        check(impact.depth().size()==2 && impact.edges().size()==2,"terminates on recursion");
        check(!parse("class A { void bad( }").diagnostics().isEmpty(),"records compiler diagnostics");
        check(compare(a,parse(src.replace("class A","class A"))).depth().isEmpty(),"no changes yield an empty graph");
    }
    static void pipeline() throws Exception {
        var base=Demo.base();var head=Demo.scenario(base,42);
        var passed=Review.execute("Points","41",base,Demo.scenario(base,41),new Suite.Examples(),"rules");
        check(passed.status().equals("passed") && passed.patch().isEmpty(),"avoids edits when the head already passes");
        var failed=Review.execute("Discount","40",base,Demo.scenario(base,40),new Suite.Examples(),"rules");
        check(failed.status().equals("failed") && failed.patch().isEmpty(),"no manufactured fix for unsupported arithmetic");
        var fixed=Review.execute("Shipping","42",base,head,new Suite.Examples(),"rules");
        check(fixed.nodes().size()==6 && fixed.edges().size()==5,"resolves the five callers of Shipping.fee");
        check(fixed.status().equals("repaired") && fixed.runs().size()==4 && !fixed.runs().get(2).ok() && fixed.runs().getLast().ok(),"rejects the first candidate and verifies the second");
        check(fixed.patch().contains("+        return subtotal >= FREE_FROM"),"preserves the intended threshold change");
        check(fixed.runs().get(1).checks().stream().filter(c -> !c.passed()).count()==2,"records both failing checks on the head");
        var broken=Review.execute("Broken","x",head,base,new Suite.Examples(),"rules");
        check(broken.status().equals("blocked") && broken.runs().size()==1,"blocks repair on a broken baseline");
        var edited=new TreeMap<>(head.files());
        edited.remove(head.tests().keySet().iterator().next());
        var blocked=Review.execute("Missing","x",base,new Snapshot("b",edited),new Suite.Examples(),"rules");
        check(blocked.status().equals("blocked") && blocked.runs().isEmpty(),"blocks a change to the tests");
        var a=index(base.production());var b=index(head.production());
        var provider=new Repairs("ollama",head.files(),b,compare(a,b));
        check(provider.parse("1|// skip") == null && provider.parse("8|first\nsecond")==null,"rejects invalid model edits");
        var candidate=provider.parse("8|return subtotal >= FREE_FROM ? 0 : 49;");
        check(candidate!=null && candidate.equals(fixed.attempts().getLast()),"parses a valid local model response");
        check(Json.response("{\"response\":\"A\\nB\\u003e\"}").equals("A\nB>"),"decodes escaped Ollama output");
        var mock=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
        mock.createContext("/api/generate", ex -> {
            try(ex) {
                String request=new String(ex.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
                if(!request.contains("Shipping#fee") || !request.contains("InvoiceTest")) {
                    ex.sendResponseHeaders(400,-1); return;
                }
                byte[] reply=Json.encode(Map.of("response","8|return subtotal >= FREE_FROM ? 0 : 49;",
                    "prompt_eval_count",41,"eval_count",17)).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                ex.sendResponseHeaders(200,reply.length);
                ex.getResponseBody().write(reply);
            }
        });
        mock.createContext("/v1/chat/completions", ex -> {
            try(ex) {
                String request=new String(ex.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
                if(!request.contains(Repairs.VLLM_MODEL) || !request.contains("\"messages\"")
                   || !request.contains("Shipping#fee") || !request.contains("InvoiceTest")) {
                    ex.sendResponseHeaders(400,-1); return;
                }
                var message=Map.of("role","assistant","content","8|return subtotal >= FREE_FROM ? 0 : 49;");
                byte[] reply=Json.encode(Map.of("choices",List.of(Map.of("message",message)),
                    "usage",Map.of("total_tokens",73))).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                ex.sendResponseHeaders(200,reply.length);
                ex.getResponseBody().write(reply);
            }
        });
        mock.start();
        try {
            provider.endpoint=java.net.URI.create("http://127.0.0.1:"+mock.getAddress().getPort()+"/api/generate");
            var httpEdit=provider.next(fixed.runs().get(1).errors());
            check(candidate.equals(httpEdit) && provider.tokens==58,"sends method and error context to a mock Ollama endpoint and counts tokens");
            var chat=new Repairs("vllm",head.files(),b,compare(a,b));
            chat.endpoint=java.net.URI.create("http://127.0.0.1:"+mock.getAddress().getPort()+chat.endpoint.getPath());
            check(candidate.equals(chat.next(fixed.runs().get(1).errors())) && chat.tokens==73,
                "sends the Qwen 7B request to a mock vLLM server and reads the repair and usage");
        } finally {mock.stop(0);}
        check(Main.metrics(fixed).contains("prscope_verified_patch 1") && Main.metrics(failed).contains("prscope_verified_patch 0"),"reports repair outcomes in Prometheus format");
        var cmd=Suite.Docker.command(Path.of("."),"test",List.of("shop.FeeTest"));
        check(cmd.containsAll(List.of("--network=none","--cap-drop=ALL","--read-only","--pull=never","--user=65534:65534")),"builds a restricted container command");
        try {
            Repairs.apply(head.files(),new Edit(head.tests().keySet().iterator().next(),1,"",""));
            throw new AssertionError("test source was writable");
        } catch (IllegalArgumentException e) {check(true,"cannot accept test-file edits");}
        fixture(base,head,fixed);
    }
    static void fixture(Snapshot base,Snapshot head,Review.Report fixed) throws Exception {
        Path dir=Files.createTempDirectory("prscope-git");
        try {
            git(dir,"init","-q","-b","main");
            git(dir,"config","--local","core.autocrlf","false");
            for(var snap:List.of(base,head)) {
                Suite.write(dir,snap.files());
                git(dir,"add","examples");
                git(dir,"-c","user.name=Test","-c","user.email=test@example.invalid","-c","commit.gpgsign=false","commit","-q","-m","Test");
            }
            var a=Snapshot.read(dir,"HEAD~1","examples/shop/");
            var b=Snapshot.read(dir,"HEAD","examples/shop/");
            check(a.files().equals(base.files()) && b.files().equals(head.files()),"reads two committed trees from real Git");
            check(git(dir,"status","--porcelain").isBlank(),"review leaves the working tree clean");
            Files.writeString(dir.resolve("candidate.patch"),fixed.patch());
            git(dir,"apply","--check","candidate.patch");
            git(dir,"apply","candidate.patch");
            check(Files.readString(dir.resolve(Demo.SHIPPING)).equals(Repairs.apply(head.files(),fixed.attempts().getLast()).get(Demo.SHIPPING)),"git apply reproduces the tested code");
        } finally {
            // Git for Windows can mark object files read-only. Only touch the test fixture.
            if (java.io.File.separatorChar=='\\') {
                try (var files=Files.walk(dir)) {
                    for (var path:files.filter(p->Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)).toList())
                        Files.setAttribute(path,"dos:readonly",false,LinkOption.NOFOLLOW_LINKS);
                }
            }
            Processes.remove(dir);
        }
    }
    static void localCompare() throws Exception {
        String sample="public class Pricing { int price(int x){return x>=7?5:6;} int total(){return price(7);} }";
        var report=LocalCompare.compare(sample,sample.replace(">=",">"));
        check(report.nodes().size()==2 && report.nodes().get(1).depth()==1,"resolves a pasted public class and caller");
        check(report.findings().size()==1 && report.findings().getFirst().from().equals("x >= 7"),"reports a changed comparison boundary");
        check(report.nodes().getFirst().previous().contains(">=") && report.runs().isEmpty(),"keeps both versions without executing user code");
        var identical=LocalCompare.compare(sample,sample);
        check(identical.nodes().isEmpty() && identical.findings().isEmpty(),"reports identical input accurately");
        try {
            LocalCompare.compare(sample,"public class Broken {");
            throw new AssertionError("malformed code accepted");
        } catch(IllegalArgumentException expected) {check(true,"rejects malformed Java in the editor");}
    }
    public static void main(String[] args) throws Exception {
        graph();pipeline();localCompare();System.out.println(count+" checks passed.");
    }
}
