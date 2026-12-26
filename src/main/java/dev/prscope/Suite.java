package dev.prscope;

import java.nio.file.*;
import java.util.*;
import javax.tools.ToolProvider;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import static dev.prscope.Processes.*;

/** Only bundled examples may use the trusted runner. External snapshots always require Docker. */
interface Suite {
    record Check(String name, boolean passed, String detail) {}
    record Run(String label, List<Check> checks, long ms) {
        boolean ok() { return !checks.isEmpty() && checks.stream().allMatch(Check::passed); }
        String errors() {return String.join("\n",checks.stream().filter(c -> !c.passed).map(c -> c.name+" "+c.detail).toList());}
        boolean comparable(Run other) { return checks.stream().map(Check::name).toList().equals(other.checks.stream().map(Check::name).toList()); }
    }
    Run test(String label, Map<String,String> files) throws Exception;

    static List<String> names(Map<String,String> files) {
        return files.keySet().stream().filter(p -> Snapshot.isTest(p) && p.endsWith("Test.java"))
            .map(p -> p.substring(p.indexOf("src/test/java/")+14,p.length()-5).replace('/','.')).sorted().toList();
    }

    static String shorten(String log) {
        String s=log.strip().replaceAll("[\\p{Cntrl}&&[^\\n\\t]]","");
        return s.substring(0,Math.min(1400,s.length()));
    }
    static void write(Path base, Map<String,String> files) throws Exception {
        for(var f:files.entrySet()) {
            var path=base.resolve(f.getKey()).normalize();
            if(!path.startsWith(base)) throw new IllegalArgumentException("Bad source path");
            Files.createDirectories(path.getParent());
            Files.writeString(path,f.getValue());
        }
    }
    static long elapsed(long start) {return (System.nanoTime()-start)/1_000_000;}

    final class Examples implements Suite {
        public Run test(String label, Map<String,String> files) throws Exception {
            long start=System.nanoTime();
            Path dir=Files.createTempDirectory("prscope-example");
            var checks=new ArrayList<Check>();
            try {
                write(dir,files);
                var args=new ArrayList<>(List.of("-proc:none","-source","21","-target","21","-d",dir.toString()));
                files.keySet().forEach(k -> args.add(dir.resolve(k).toString()));
                var out=new ByteArrayOutputStream();
                if(ToolProvider.getSystemJavaCompiler().run(null,out,out,args.toArray(String[]::new))!=0)
                    return new Run(label,List.of(new Check("Compilation",false,shorten(out.toString(StandardCharsets.UTF_8)))),elapsed(start));
                for(var name:names(files)) {
                    var result=run(dir,10,16_384,List.of(Path.of(System.getProperty("java.home"),"bin","java").toString(),
                        "-Xmx64m","-ea","-cp",dir.toString(),name));
                    checks.add(new Check(name,result.code()==0,shorten(result.log())));
                }
                return new Run(label,checks,elapsed(start));
            } finally {remove(dir);}
        }
    }

    final class Docker implements Suite {
        static final String IMAGE="eclipse-temurin:21-jdk";
        static List<String> command(Path dir,String id,List<String> names) {
            String script="""
                set -eu
                find /source -type f -name '*.java' > /tmp/files
                mkdir /tmp/classes
                javac -J-Xmx240m -encoding UTF-8 --release 21 -proc:none -d /tmp/classes @/tmp/files
                for check in "$@"; do
                  java -ea -Xmx96m -cp /tmp/classes "$check"
                done
                """;
            var cmd=new ArrayList<>(List.of("docker","run","--pull=never","--name",id,"--rm","--network=none",
                "--read-only","--user=65534:65534","--cap-drop=ALL","--security-opt=no-new-privileges",
                "--pids-limit=128","--cpus=1","--memory=640m","--memory-swap=640m","--log-driver=none",
                "--tmpfs","/tmp:rw,nosuid,nodev,noexec,size=96m,mode=1777","--workdir=/tmp",
                "--mount","type=bind,source="+dir.toAbsolutePath()+",target=/source,readonly",
                "--entrypoint","/bin/sh",IMAGE,"-ec",script,"checks"));
            cmd.addAll(names);
            return cmd;
        }
        public Run test(String label, Map<String,String> files) throws Exception {
            long start=System.nanoTime();
            var names=names(files);
            if(names.isEmpty()) throw new IllegalArgumentException("Need at least one *Test.java main under src/test/java.");
            Path dir=Files.createTempDirectory("prscope-source");
            String id="prscope-"+UUID.randomUUID();
            try {
                write(dir,files);
                // The container's unprivileged user needs read/traverse permissions on this temporary tree.
                try(var paths=Files.walk(dir)) {
                    for (Path p:paths.toList()) {
                        if (Files.getFileAttributeView(p,java.nio.file.attribute.PosixFileAttributeView.class)!=null)
                            Files.setPosixFilePermissions(p,java.nio.file.attribute.PosixFilePermissions.fromString(
                                Files.isDirectory(p) ? "rwxr-xr-x" : "rw-r--r--"));
                    }
                }
                var r=run(dir,55,32768,command(dir,id,names));
                if (r.code()>=124 || r.code()<0)
                    throw new IllegalStateException("Docker unavailable or run interrupted. "+shorten(r.log()));
                return new Run(label,List.of(new Check("Suite ("+names.size()+" test classes)",r.code()==0,shorten(r.log()))),elapsed(start));
            } finally {
                try { run(dir,8,8192,List.of("docker","rm","-f",id)); }
                catch(java.io.IOException ignored) { /* docker missing, keep original error */ }
                remove(dir);
            }
        }
    }
}
