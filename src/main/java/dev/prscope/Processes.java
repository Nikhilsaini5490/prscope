package dev.prscope;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

final class Processes {
    record Result(int code, String log) {}
    static Result run(Path dir, int seconds, int cap, List<String> command) throws IOException, InterruptedException {
        var builder = new ProcessBuilder(command).directory(dir.toFile()).redirectErrorStream(true);
        var process=builder.start();
        process.getOutputStream().close();
        var data=new ByteArrayOutputStream();
        Thread reader=Thread.ofPlatform().daemon().start(() -> {
            try (var in=process.getInputStream()) {
                byte[] buffer=new byte[8192];
                for (int n;(n=in.read(buffer))!=-1;) {
                    data.write(buffer,0,Math.min(n,Math.max(0,cap+1-data.size())));
                }
            } catch(IOException ignored) { /* process closed */ }
        });
        boolean done=process.waitFor(seconds,TimeUnit.SECONDS);
        if(!done) {
            process.descendants().forEach(ProcessHandle::destroyForcibly);
            process.destroyForcibly().waitFor(3,TimeUnit.SECONDS);
        }
        reader.join(2000);
        if (!done || reader.isAlive()) return new Result(124,"Process exceeded the time limit.");
        if (data.size()>cap) return new Result(125,"Process exceeded the output limit.");
        return new Result(process.exitValue(),data.toString(StandardCharsets.UTF_8));
    }

    static void remove(Path dir) throws IOException {
        try (var paths=Files.walk(dir)) {
            for(var p : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
        }
    }
}
