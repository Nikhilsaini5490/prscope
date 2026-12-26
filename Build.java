import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.jar.*;
import javax.tools.ToolProvider;

/** Tiny build launcher. Only a full JDK 21 is needed on a fresh laptop. */
public class Build {
    public static void main(String[] args) throws Exception {
        Path classes = Path.of("build/classes"), jar = Path.of("build/prscope.jar");
        if (Files.exists(classes)) {
            try (var paths = Files.walk(classes)) {
                for (var p : paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(p);
            }
        }
        Files.createDirectories(classes);
        var javac = ToolProvider.getSystemJavaCompiler();
        if (javac == null) throw new IllegalStateException("Install a full JDK 21.");
        var options = new ArrayList<>(List.of("-source","21","-target","21","-encoding","UTF-8","-proc:none","-d",classes.toString()));
        boolean tests = args.length > 0 && args[0].equals("test");
        for (String dir : tests ? List.of("main","test") : List.of("main")) {
            try (var files = Files.walk(Path.of("src",dir,"java"))) {
                files.filter(p -> p.toString().endsWith(".java")).sorted().forEach(p -> options.add(p.toString()));
            }
        }
        if (javac.run(null,null,null,options.toArray(String[]::new)) != 0) System.exit(1);
        var manifest = new Manifest();
        manifest.getMainAttributes().putValue("Manifest-Version","1.0");
        manifest.getMainAttributes().putValue("Main-Class","dev.prscope.Main");
        try (var out = new JarOutputStream(Files.newOutputStream(jar), manifest)) {
            for (String dir : List.of("build/classes", "web", "examples")) {
                Path folder = Path.of(dir);
                try (var files = Files.walk(folder)) {
                    for (var file : files.filter(Files::isRegularFile).sorted().toList()) {
                        String name = (folder.equals(classes) ? folder.relativize(file) : file).toString().replace('\\','/');
                        if (name.startsWith("web/") && !name.matches("web/(index.html|app.js|style.css|mark.svg)")) continue;
                        if (name.startsWith("examples/") && !name.endsWith(".java")) continue;
                        out.putNextEntry(new JarEntry(name));
                        Files.copy(file,out);
                        out.closeEntry();
                    }
                }
            }
        }
        if (args.length == 0 || args[0].equals("build")) {
            System.out.println("Built " + jar);
            return;
        }
        var cmd = new ArrayList<>(List.of(Path.of(System.getProperty("java.home"),"bin","java").toString(),
            "-Xmx512m","-ea","-cp",jar.toString(),tests ? "dev.prscope.EngineTest" : "dev.prscope.Main"));
        if (!tests) cmd.addAll(List.of(args));
        System.exit(new ProcessBuilder(cmd).inheritIO().start().waitFor());
    }
}
