package dev.prscope;

import java.nio.file.Path;
import java.util.*;

/** Read Git objects, never check out a branch or run the repository's build. */
record Snapshot(String revision, Map<String,String> files) {
    static String git(Path root, String... args) throws Exception {
        var cmd = new ArrayList<>(List.of("git","--no-pager","--no-replace-objects"));
        cmd.addAll(Arrays.asList(args));
        var result=Processes.run(root,20,4_000_000,cmd);
        if(result.code()!=0) throw new IllegalArgumentException("Git read failed: "+result.log().strip());
        return result.log();
    }

    static Snapshot read(Path root, String ref, String scope) throws Exception {
        if (!scope.isEmpty() && !scope.matches("([a-zA-Z0-9_-]+/)+"))
            throw new IllegalArgumentException("Scope must be a relative project folder.");
        String sha=git(root,"rev-parse","--verify","--end-of-options",ref+"^{commit}").strip();
        if (!sha.matches("[a-f0-9]{40,64}")) throw new IllegalArgumentException("Invalid Git revision");
        var files=new TreeMap<String,String>();
        var folded=new HashSet<String>();
        int total=0;
        String tree=git(root,"ls-tree","-rzl",sha,"--",scope+"src/main/java/",scope+"src/test/java/");
        for (var row:tree.split("\0")) {
            if(row.isEmpty()) continue;
            String[] parts=row.split("\t",2);
            String file=parts[1];
            if(!file.endsWith(".java")) continue;
            String[] meta=parts[0].trim().split("\\s+");
            if(!file.matches("([a-zA-Z0-9_$-]+/)+[a-zA-Z0-9_$-]+[.]java") ||
                !meta[0].matches("100(644|755)") || !folded.add(file.toLowerCase(Locale.ROOT)))
                throw new IllegalArgumentException("Unsupported path or symbolic link: "+file);
            int size=Integer.parseInt(meta[3]);
            total+=size;
            if(files.size()>=300 || size>256_000 || total>3_000_000)
                throw new IllegalArgumentException("Review a smaller module with --scope.");
            String code=git(root,"cat-file","blob",meta[2]).replace("\r\n","\n");
            if(code.indexOf('\uFFFD')>=0 || code.indexOf('\0')>=0) throw new IllegalArgumentException("Expected UTF-8 source.");
            files.put(file,code);
        }
        return new Snapshot(sha,files);
    }
    static boolean isTest(String path) { return path.startsWith("src/test/java/") || path.contains("/src/test/java/"); }
    Map<String,String> production() {
        var result=new TreeMap<>(files);
        result.keySet().removeIf(Snapshot::isTest);
        return result;
    }
    Map<String,String> tests() {
        var result=new TreeMap<>(files);
        result.keySet().removeIf(k -> !isTest(k));
        return result;
    }
}
