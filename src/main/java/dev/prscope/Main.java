package dev.prscope;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.nio.file.*;
import java.io.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

public final class Main {
    static final String HELP="""
        PRScope | JDK 21
        java Build.java demo [--open] [--port 8787]
        java Build.java sample
        java Build.java export
        java Build.java review --repo PATH --base REF [--head HEAD] [--scope MODULE]
                               [--test] [--repair rules|ranked|ollama|vllm] [--serve] [--gate]
        java Build.java test
        With a built JAR use java -jar build/prscope.jar instead of java Build.java.
        """;
    static final Map<String,String> TYPES=Map.of("/index.html","text/html","/app.js","text/javascript",
        "/style.css","text/css","/mark.svg","image/svg+xml","/reviews.json","application/json");

    // Use a private index so staged files and the working tree are never changed.
    private static void offerFix(Path repo, String head, String patch) throws Exception {
        String branch="prscope/fix-"+head.substring(0,12);
        var preview=new javax.swing.JTextArea("Repository: "+repo+"\nNew local branch: "+branch+
            "\nBase commit: "+head+"\nYour current files stay in place. Nothing is pushed.\n\n"+patch,17,74);
        preview.setEditable(false);
        preview.setCaretPosition(0);
        int choice=javax.swing.JOptionPane.showOptionDialog(null,new javax.swing.JScrollPane(preview),
            "PRScope | Review Docker-tested repair",javax.swing.JOptionPane.YES_NO_OPTION,
            javax.swing.JOptionPane.PLAIN_MESSAGE,null,new String[]{"Create local fix commit","Skip"},"Skip");
        if(choice!=0)return;
        Path temp=Files.createTempDirectory("prscope-fix-");
        try {
            Path diff=Files.writeString(temp.resolve("fix.patch"),patch,UTF_8);
            Path index=temp.resolve("index");
            gitIndex(repo,index,"read-tree",head);
            gitIndex(repo,index,"apply","--cached","--whitespace=nowarn",diff.toString());
            String tree=gitIndex(repo,index,"write-tree");
            String commit=gitIndex(repo,index,"commit-tree",tree,"-p",head,"-m","Apply Docker-tested PRScope repair");
            gitIndex(repo,index,"branch",branch,commit);
            System.out.println("Created local branch "+branch+" at "+commit);
        } finally {
            Files.deleteIfExists(temp.resolve("index.lock"));
            Files.deleteIfExists(temp.resolve("index"));
            Files.deleteIfExists(temp.resolve("fix.patch"));
            Files.deleteIfExists(temp);
        }
    }

    private static String gitIndex(Path repo,Path index,String... args) throws Exception {
        var cmd=new ArrayList<>(List.of("git","--no-replace-objects"));
        cmd.addAll(List.of(args));
        var builder=new ProcessBuilder(cmd).directory(repo.toFile()).redirectError(ProcessBuilder.Redirect.INHERIT);
        builder.environment().put("GIT_INDEX_FILE",index.toAbsolutePath().toString());
        var process=builder.start();
        process.getOutputStream().close();
        String result=new String(process.getInputStream().readAllBytes(),UTF_8).strip();
        if(process.waitFor()!=0)throw new IOException("git "+args[0]+" failed. See Git output above.");
        return result;
    }

    public static void main(String[] args) throws Exception {
        if(args.length==0) args=new String[]{"demo","--open"};
        if(args[0].equals("--help")) {System.out.println(HELP);return;}
        var o=new HashMap<String,String>();
        for(int i=1;i<args.length;i++) {
            var arg=args[i];
            switch(arg) {
                case "--test","--serve","--gate","--open" -> o.put(arg,"true");
                case "--repo","--base","--head","--scope","--repair","--port" -> {
                    if(i+1>=args.length) throw new IllegalArgumentException("Missing value for "+arg);
                    o.put(arg,args[++i]);
                }
                default -> throw new IllegalArgumentException("Unknown option "+arg);
            }
        }
        if (args[0].equals("sample")) {Demo.sample();return;}
        Path out=Files.createDirectories(Path.of("reports"));
        String data;
        String metrics=null;
        boolean fail=false;
        if(args[0].equals("demo") || args[0].equals("export")) {
            data=Json.encode(Demo.build());
            if(args[0].equals("export")) {
                var site=Files.createDirectories(Path.of("build/site"));
                for(String path:TYPES.keySet()) Files.write(site.resolve(path.substring(1)),
                    path.equals("/reviews.json")?data.getBytes(UTF_8):Demo.resource("web"+path));
                Files.writeString(Path.of("build","Open-Demo.html"),offline(data));
                System.out.println("Static demo exported to "+site+" and build/Open-Demo.html");
            }
        } else if(args[0].equals("review")) {
            Path repo=Path.of(o.getOrDefault("--repo",".")).toAbsolutePath().normalize();
            String scope=o.getOrDefault("--scope","").replaceAll("/+$","");
            if(!scope.isEmpty()) scope+="/";
            var base=Snapshot.read(repo,o.getOrDefault("--base","HEAD~1"),scope);
            var head=Snapshot.read(repo,o.getOrDefault("--head","HEAD"),scope);
            if(base.files().isEmpty() && head.files().isEmpty()) throw new IllegalArgumentException("No Java sources found. Check --scope and src/main/java.");
            String mode=o.getOrDefault("--repair","none");
            if(!Set.of("none","rules","ranked","ollama","vllm").contains(mode)) throw new IllegalArgumentException("Use rules, ranked, ollama or vllm");
            boolean test=o.containsKey("--test")||!mode.equals("none");
            for (String f:List.of("candidate.patch","summary.md","review.json","prscope.prom"))
                Files.deleteIfExists(out.resolve(f));
            var report=Review.execute("Review "+base.revision().substring(0,8)+" to "+head.revision().substring(0,8),
                "Git",base,head,test?new Suite.Docker():null,mode);
            data=Json.encode(Map.of("version",1,"reviews",List.of(report)));
            if(!report.patch().isEmpty()) Files.writeString(out.resolve("candidate.patch"),report.patch());
            if (o.containsKey("--open") && report.status().equals("repaired")
                    && !report.patch().isBlank() && !java.awt.GraphicsEnvironment.isHeadless()) {
                try { offerFix(repo, head.revision(), report.patch()); }
                catch (Exception e) { System.err.println("Could not create fix branch: "+e.getMessage()); }
            }
            metrics=metrics(report);
            Files.writeString(out.resolve("prscope.prom"),metrics);
            String markdown=summary(report);
            Files.writeString(out.resolve("summary.md"),markdown);
            System.out.println(markdown);
            fail=o.containsKey("--gate") && !report.status().equals("passed");
        } else throw new IllegalArgumentException(HELP);
        Files.writeString(out.resolve(args[0].equals("review")?"review.json":"demo.json"),data);
        if(args[0].equals("demo")||o.containsKey("--serve")) serve(data,metrics,Integer.parseInt(o.getOrDefault("--port","8787")),o.containsKey("--open"));
        else if(fail) System.exit(2);
    }
    static String offline(String json) throws IOException {
        String encoded=Base64.getEncoder().encodeToString(json.getBytes(UTF_8));
        String mark=Base64.getEncoder().encodeToString(Demo.resource("web/mark.svg"));
        String js=new String(Demo.resource("web/app.js"),UTF_8);
        String css=new String(Demo.resource("web/style.css"),UTF_8);
        return new String(Demo.resource("web/index.html"),UTF_8)
            .replace("mark.svg","data:image/svg+xml;base64,"+mark)
            .replace("<link rel=\"stylesheet\" href=\"style.css\">","<style>"+css+"</style>")
            .replace("<script defer src=\"app.js\"></script>","")
            .replace("</body>","<script id=\"bundle\" type=\"application/octet-stream\">"+encoded+"</script><script>"+js+"</script></body>");
    }

    static String metrics(Review.Report r) {
        return "# TYPE prscope_review_duration_seconds gauge\nprscope_review_duration_seconds "+(r.ms()/1000.0)
            +"\n# TYPE prscope_affected_methods gauge\nprscope_affected_methods "+r.nodes().size()
            +"\n# TYPE prscope_model_tokens gauge\nprscope_model_tokens "+r.tokens()
            +"\n# TYPE prscope_test_runs gauge\nprscope_test_runs "+r.runs().size()
            +"\n# TYPE prscope_verified_patch gauge\nprscope_verified_patch "+(r.patch().isEmpty()?0:1)+"\n";
    }
    static String summary(Review.Report r) {
        long changed=r.nodes().stream().filter(n -> n.depth()==0).count();
        var md=new StringBuilder("## PRScope · "+r.status()+"\n\n"+r.summary()+"\n\n");
        md.append("Compared `"+r.base()+"` with `"+r.head()+"`.\n\n");
        md.append(changed+(changed==1?" changed method, ":" changed methods, ")+(r.nodes().size()-changed)+" callers, "+r.runs().size()+" runs, "+r.ms()+" ms.\n\n");
        for(var node:r.nodes().stream().limit(35).toList()) md.append("- "+(node.depth()==0?"Changed":"Caller")+" `"+node.id().replaceAll("[^a-zA-Z0-9.$#(), _\\[\\]]","?")+"`\n");
        for(var f:r.findings()) md.append("\nComparison changed at line "+f.line()+". "+f.advice()+"\n");
        for(var run:r.runs()) md.append("\n**"+run.label()+"** "+(run.ok()?"passed":"failed")+" in "+run.ms()+" ms.\n");
        if(!r.warnings().isEmpty()) md.append("\nSee report for "+r.warnings().size()+" warnings.\n");
        if(!r.patch().isEmpty()) md.append("\nThe verified candidate is in `reports/candidate.patch`. The original head still fails.\n");
        return md.toString();
    }
    static void serve(String json,String metrics,int port,boolean open) throws Exception {
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",port),16);
        server.createContext("/",ex -> {
            try(ex) {
                String p=ex.getRequestURI().getPath();
                if(p.equals("/")) p="/index.html";
                if(p.equals(LocalCompare.ENDPOINT)) { LocalCompare.handle(ex); return; }
                boolean metric=metrics!=null && p.equals("/metrics");
                if(!ex.getRequestMethod().equals("GET") || (!TYPES.containsKey(p) && !metric)) {ex.sendResponseHeaders(404,-1);return;}
                byte[] body=metric ? metrics.getBytes(UTF_8) : p.equals("/reviews.json")?json.getBytes(UTF_8):Demo.resource("web"+p);
                var h=ex.getResponseHeaders();
                if(p.equals("/reviews.json")) h.set("X-PRScope-Local","1");
                h.set("Content-Type",(metric?"text/plain; version=0.0.4":TYPES.get(p))+"; charset=utf-8");
                h.set("Cache-Control","no-store");
                h.set("X-Content-Type-Options","nosniff");
                h.set("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
                ex.sendResponseHeaders(200,body.length);
                ex.getResponseBody().write(body);
            }
        });
        server.start();
        var url=URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/");
        System.out.println("Open "+url+"   (Ctrl+C to stop)");
        if(open) try {
            if(java.awt.Desktop.isDesktopSupported()) java.awt.Desktop.getDesktop().browse(url);
        } catch(Exception e) {System.out.println("Open the printed link in your browser.");}
    }
}
