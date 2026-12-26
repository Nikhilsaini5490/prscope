package dev.prscope;

import com.sun.source.tree.*;
import com.sun.source.util.*;
import javax.lang.model.element.*;
import javax.tools.*;
import java.nio.file.*;
import java.net.URI;
import java.util.*;
import java.io.IOException;

/** Symbol-resolved call edges. No class generation, annotation processing or build scripts. */
final class Analyzer {
    record Edit(String file, int line, String before, String after) {}
    record Comparison(String lhs, String op, String rhs, int line) {}
    record Method(String file, int start, int end, String body, Set<String> calls,
                  List<Edit> edits, List<Comparison> comparisons) {}
    record Index(Map<String,Method> methods, List<String> diagnostics) {}
    record Edge(String caller, String callee) {}
    record Impact(List<String> changed, Map<String,Integer> depth, List<Edge> edges) {}

    private static String id(ExecutableElement m) {
        return m.getEnclosingElement() + "#" + m;
    }
    private static JavaFileObject source(String file, String code) {
        return new SimpleJavaFileObject(Path.of(file).toAbsolutePath().toUri(),JavaFileObject.Kind.SOURCE) {
            @Override public CharSequence getCharContent(boolean ignoreErrors) { return code; }
        };
    }
    static Index index(Map<String,String> files) throws IOException {
        Map<String,Method> methods = new TreeMap<>();
        List<String> errors = new ArrayList<>();
        if (files.isEmpty()) return new Index(methods,errors);
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null) throw new IOException("JDK compiler unavailable. Install a full JDK 21.");
        Map<URI,String> paths = new HashMap<>();
        var units = files.entrySet().stream().map(e -> {
            var file = source(e.getKey(),e.getValue());
            paths.put(file.toUri(),e.getKey());
            return file;
        }).toList();
        DiagnosticListener<JavaFileObject> listener = d -> {
            if (d.getKind() == Diagnostic.Kind.ERROR && errors.size()<12) {
                String file = d.getSource()==null ? "project" : paths.get(d.getSource().toUri());
                errors.add(file + ":" + d.getLineNumber() + " " + d.getCode());
            }
        };
        try (var fm = compiler.getStandardFileManager(listener, Locale.ROOT, null)) {
            fm.setLocationFromPaths(StandardLocation.CLASS_PATH, List.of());
            fm.setLocationFromPaths(StandardLocation.SOURCE_PATH, List.of());
            var task = (JavacTask)compiler.getTask(null,fm,listener,
                List.of("-proc:none","-implicit:none","-source","21","-target","21"),null,units);
            var parsed = task.parse();
            task.analyze();
            var trees = Trees.instance(task);
            for (var unit : parsed) {
                String file = paths.get(unit.getSourceFile().toUri());
                var positions = trees.getSourcePositions();
                var lines = unit.getLineMap();
                new TreePathScanner<Void,Void>() {
                    Method active;
                    @Override public Void visitMethod(MethodTree node, Void ignored) {
                        long from = positions.getStartPosition(unit,node);
                        long to = positions.getEndPosition(unit,node);
                        if (from < 0 || to <= from || !(trees.getElement(getCurrentPath()) instanceof ExecutableElement m)) return null;
                        Method parent = active;
                        active = new Method(file,(int)lines.getLineNumber(from),(int)lines.getLineNumber(to-1),
                            node.toString(),new TreeSet<>(),new ArrayList<>(),new ArrayList<>());
                        methods.put(id(m),active);
                        super.visitMethod(node,ignored);
                        active=parent;
                        return null;
                    }
                    private void recordCall() {
                        if (active != null && trees.getElement(getCurrentPath()) instanceof ExecutableElement m)
                            active.calls.add(id(m));
                    }
                    @Override public Void visitMethodInvocation(MethodInvocationTree t, Void v) {
                        recordCall(); return super.visitMethodInvocation(t,v);
                    }
                    @Override public Void visitNewClass(NewClassTree t, Void v) {
                        recordCall(); return super.visitNewClass(t,v);
                    }
                    @Override public Void visitMemberReference(MemberReferenceTree t, Void v) {
                        recordCall(); return super.visitMemberReference(t,v);
                    }
                    @Override public Void visitBinary(BinaryTree node, Void v) {
                        String replacement = switch (node.getKind()) {
                            case GREATER_THAN -> ">=";
                            case GREATER_THAN_EQUAL -> ">";
                            case LESS_THAN -> "<=";
                            case LESS_THAN_EQUAL -> "<";
                            case EQUAL_TO -> "!=";
                            case NOT_EQUAL_TO -> "==";
                            default -> null;
                        };
                        if (active!=null && replacement!=null) {
                            int a=(int)positions.getEndPosition(unit,node.getLeftOperand());
                            int b=(int)positions.getStartPosition(unit,node.getRightOperand());
                            String code=files.get(file);
                            if (a>=0 && b>a && b<=code.length() && code.substring(a,b).matches("[ \\t]*[!=<>]=?[ \\t]*")) {
                                int pos=a+code.substring(a,b).indexOf(code.substring(a,b).trim());
                                int lo=code.lastIndexOf('\n',pos-1)+1, hi=code.indexOf('\n',pos);
                                if (hi<0) hi=code.length();
                                String before=code.substring(lo,hi);
                                String after=code.substring(lo,pos)+replacement+code.substring(pos+code.substring(a,b).trim().length(),hi);
                                active.edits.add(new Edit(file,(int)lines.getLineNumber(pos),before,after));
                                active.comparisons.add(new Comparison(node.getLeftOperand().toString(),code.substring(a,b).trim(),
                                    node.getRightOperand().toString(),(int)lines.getLineNumber(pos)));
                            }
                        }
                        return super.visitBinary(node,v);
                    }
                }.scan(unit,null);
            }
        }
        return new Index(methods,errors);
    }

    static Impact compare(Index base, Index head) {
        Set<String> names = new TreeSet<>(base.methods.keySet());
        names.addAll(head.methods.keySet());
        List<String> changed = names.stream().filter(id -> {
            var a=base.methods.get(id); var b=head.methods.get(id);
            return a==null || b==null || !a.body.equals(b.body) || !a.calls.equals(b.calls);
        }).toList();
        Map<String,Set<String>> callers = new TreeMap<>();
        for (var index : List.of(base,head)) index.methods.forEach((caller,m) -> {
            for (String callee : m.calls) if (names.contains(callee))
                callers.computeIfAbsent(callee,k -> new TreeSet<>()).add(caller);
        });
        Map<String,Integer> depth = new LinkedHashMap<>();
        var queue = new ArrayDeque<>(changed);
        changed.forEach(id -> depth.put(id,0));
        var edges = new ArrayList<Edge>();
        while (!queue.isEmpty()) {
            String callee=queue.remove();
            for (String caller : callers.getOrDefault(callee,Set.of())) {
                edges.add(new Edge(caller,callee));
                if (depth.putIfAbsent(caller,depth.get(callee)+1)==null) queue.add(caller);
            }
        }
        return new Impact(changed,depth,edges);
    }
}
