package dev.prscope;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.net.URLDecoder;
import java.util.*;
import java.util.regex.Pattern;
import static java.nio.charset.StandardCharsets.UTF_8;

/**
 * Loopback-only comparison of two Java sources. No project paths, Git commands,
 * test execution or AI requests are accepted over this interface.
 */
final class LocalCompare {
    static final int MAX_REQUEST = 1_000_000;
    private static final Pattern TYPE = Pattern.compile(
        "\\bpublic\\s+(?:(?:final|abstract|sealed|non-sealed|strictfp)\\s+)*(?:class|record|enum|interface)\\s+([A-Za-z_$][\\w$]*)");
    static final String ENDPOINT="/compare";

    static Snapshot snapshot(String revision,String code) {
        code=code.replace("\r\n","\n").replace('\r','\n');
        if(code.startsWith("\uFEFF")) code=code.substring(1);
        if(code.isBlank() || code.indexOf('\0')>=0 || code.length()>100_000)
            throw new IllegalArgumentException("Enter a Java source file of up to 100,000 characters on each side.");
        var match=TYPE.matcher(code);
        String name=match.find()?match.group(1):"Snippet";
        if(name.length()>140) throw new IllegalArgumentException("Use a shorter Java type name.");
        return new Snapshot(revision,Map.of(name+".java",code));
    }

    static Review.Report compare(String before, String after) throws Exception {
        var base=snapshot("Original",before);
        var head=snapshot("Proposed",after);
        var r=Review.execute("Java source comparison","Local",base,head,null,"none");
        if(!r.warnings().isEmpty() && r.warnings().stream().anyMatch(s->s.startsWith("Base:") || s.startsWith("Head:")))
            throw new IllegalArgumentException("Check the Java source. Include the full class and any required types. "+String.join("  ",r.warnings().subList(0,Math.min(3,r.warnings().size()))));
        return r;
    }

    static void send(HttpExchange ex,int status,String body) throws IOException {
        var h=ex.getResponseHeaders();
        h.set("Content-Type",status==200?"application/json; charset=utf-8":"text/plain; charset=utf-8");
        h.set("Cache-Control","no-store");
        h.set("X-Content-Type-Options","nosniff");
        byte[] bytes=body.getBytes(UTF_8);
        ex.sendResponseHeaders(status,bytes.length);
        ex.getResponseBody().write(bytes);
    }

    static void handle(HttpExchange ex) throws IOException {
        if (!ex.getRequestMethod().equals("POST")) {send(ex,405,"POST required");return;}
        var h=ex.getRequestHeaders();
        String host="127.0.0.1:"+ex.getLocalAddress().getPort();
        if(!host.equals(h.getFirst("Host")) || !("http://"+host).equals(h.getFirst("Origin"))
           || !"1".equals(h.getFirst("X-PRScope-Local"))) {
            send(ex,403,"Open PRScope using the local address printed in the terminal.");return;
        }
        var raw=ex.getRequestBody().readNBytes(MAX_REQUEST+1);
        if(raw.length>MAX_REQUEST){send(ex,413,"The combined sources exceed the request limit.");return;}
        String result;
        try {
            var fields=new HashMap<String,String>();
            for(var pair:new String(raw,UTF_8).split("&",3)){
                String[] field=pair.split("=",2);
                if(field.length!=2 || !Set.of("before","after").contains(field[0]))
                    throw new IllegalArgumentException("Expected the original and proposed Java files.");
                fields.put(field[0], URLDecoder.decode(field[1],UTF_8));
            }
            var report=compare(fields.getOrDefault("before",""),fields.getOrDefault("after",""));
            result=Json.encode(Map.of("version",1,"reviews",List.of(report)));
        } catch(IllegalArgumentException e) {
            send(ex,400,e.getMessage()==null?"Invalid source":e.getMessage());return;
        } catch(Exception | StackOverflowError e) {
            send(ex,422,"The compiler could not resolve this input. Try a smaller self-contained class.");return;
        }
        send(ex,200,result);
    }
}
