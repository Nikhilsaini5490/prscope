package dev.prscope;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.nio.file.*;
import javax.tools.ToolProvider;

/** Trusted scenarios are constructed exclusively from resources packaged with PRScope. */
final class Demo {
    static final String ROOT="examples/shop/src/";
    static final String SHIPPING=ROOT+"main/java/shop/Shipping.java";
    static final String CHECKOUT=ROOT+"main/java/shop/Checkout.java";
    static byte[] resource(String p) throws IOException {
        try (var in=Demo.class.getResourceAsStream("/"+p)) {
            if(in==null) throw new IOException("Missing resource "+p);
            return in.readAllBytes();
        }
    }
    static Snapshot base() throws IOException {
        var files=new TreeMap<String,String>();
        for (String name:List.of("Shipping","Checkout","Receipt","ThresholdTest","BelowTest","AboveTest",
                "NegativeTest","InvoiceTest","DiscountTest")) {
            String path=ROOT+(name.endsWith("Test")?"test":"main")+"/java/shop/"+name+".java";
            files.put(path,new String(resource(path),StandardCharsets.UTF_8).replace("\r\n","\n"));
        }
        return new Snapshot("main",files);
    }
    static Snapshot scenario(Snapshot base,int number) {
        var files=new TreeMap<>(base.files());
        String branch=switch(number) {
            case 42 -> {
                files.put(SHIPPING,files.get(SHIPPING).replace("= 1000;","= 500;").replace(">= FREE_FROM","> FREE_FROM"));
                yield "feature/free-shipping";
            }
            case 41 -> {
                files.put(CHECKOUT,files.get(CHECKOUT).replace("subtotal / 10;","Math.min(100, subtotal / 10);"));
                yield "feature/points-cap";
            }
            case 40 -> {
                files.put(CHECKOUT,files.get(CHECKOUT).replace("subtotal * 5 / 100","subtotal / 100 * 5"));
                yield "refactor/discount";
            }
            default -> throw new IllegalArgumentException("Unknown example");
        };
        return new Snapshot(branch,files);
    }
    /** Reproduce the first scenario as two Git commits, without touching any user repository. */
    static void sample() throws Exception {
        Path dir=Path.of("build","sample-repo").toAbsolutePath();
        if (Files.exists(dir)) throw new IOException("build/sample-repo already exists. Reuse it or rename it before generating another.");
        Files.createDirectories(dir);
        Snapshot.git(dir,"init","-q","-b","main");
        Snapshot.git(dir,"config","--local","core.autocrlf","false");
        var original=base();
        for(var revision:List.of(original,scenario(original,42))) {
            if(revision!=original) Snapshot.git(dir,"checkout","-q","-b",revision.revision());
            Suite.write(dir,revision.files());
            Snapshot.git(dir,"add","examples");
            Snapshot.git(dir,"-c","user.name=PRScope example","-c","user.email=sample@example.invalid",
                "-c","commit.gpgsign=false","commit","-q","-m",revision==original?"Create checkout and six checks":"Lower the free shipping threshold");
        }
        System.out.println("Sample repository created at "+dir);
        System.out.println("java -jar build/prscope.jar review --repo build/sample-repo --scope examples/shop --base main --head HEAD --serve");
    }

    // Sample the actual compiled example, so the interactive demo has no second copy of the pricing logic.
    private static List<Integer> sample(String source) throws Exception {
        Path dir=Files.createTempDirectory("prscope-sample");
        try {
            var file=Files.writeString(dir.resolve("Shipping.java"),source);
            if(ToolProvider.getSystemJavaCompiler().run(null,null,null,"-proc:none","-d",dir.toString(),file.toString())!=0)
                throw new IOException("Example did not compile");
            var urls=new java.net.URL[]{dir.toUri().toURL()};
            try (var loader=new java.net.URLClassLoader(urls,ClassLoader.getPlatformClassLoader())) {
                var fee=loader.loadClass("shop.Shipping").getMethod("fee",int.class);
                var values=new ArrayList<Integer>();
                for(int i=0;i<=1500;i++) values.add((int)fee.invoke(null,i));
                return values;
            }
        } finally {Processes.remove(dir);}
    }
    static Map<String,Object> build() throws Exception {
        var base=base();
        var examples=new ArrayList<Review.Report>();
        var names=List.of("Lower the free shipping threshold","Cap loyalty points per order","Simplify discount rounding");
        var probe=new ArrayList<List<Integer>>();
        for(int i=42;i>=40;i--) {
            var head=scenario(base,i);
            var report=Review.execute(names.get(42-i),"#"+i,base,head,new Suite.Examples(),"rules");
            examples.add(report);
            System.out.printf("Demo #%d  %-9s  %d checks in final run  %d ms%n",i,report.status(),report.runs().getLast().checks().size(),report.ms());
            if(i==42 && report.status().equals("repaired")) {
                var fixed=Repairs.apply(head.files(),report.attempts().getLast());
                for (var files:List.of(base.files(),head.files(),fixed)) probe.add(sample(files.get(SHIPPING)));
            }
        }
        return Map.of("version",1,"reviews",examples,"probe",probe);
    }
}
