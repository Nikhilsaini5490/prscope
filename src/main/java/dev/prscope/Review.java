package dev.prscope;

import java.util.*;
import static dev.prscope.Analyzer.*;
import static dev.prscope.Suite.*;

final class Review {
    record Node(String id, String file, int line, int depth, String source, String previous, String kind) {}
    record Finding(String id, int line, String from, String to, String advice) {}
    static List<Finding> findings(Index base, Index head, Impact impact) {
        var found=new ArrayList<Finding>();
        for(var id:impact.changed()) {
            Method a=base.methods().get(id), b=head.methods().get(id);
            if(a==null || b==null || a.comparisons().size()!=b.comparisons().size()) continue;
            for(int i=0;i<a.comparisons().size();i++) {
                Comparison old=a.comparisons().get(i), now=b.comparisons().get(i);
                if(!old.lhs().equals(now.lhs()) || !old.rhs().equals(now.rhs()) || old.op().equals(now.op())) continue;
                String operands=now.lhs()+" "+now.op()+" "+now.rhs();
                String advice=Set.of("==","!=").contains(now.op()) ?
                    "Test both matching and different values. Check which branch should run." :
                    "Test the exact threshold and the nearest values on either side.";
                found.add(new Finding(id,now.line(),old.lhs()+" "+old.op()+" "+old.rhs(),operands,advice));
                if(found.size()==50) return found;
            }
        }
        return found;
    }
    record Report(String title, String key, String base, String head, String status, String summary,
                  String runner, String engine, List<String> files, List<Node> nodes, List<Edge> edges, List<Finding> findings,
                  List<Run> runs, List<Edit> attempts, String patch, List<String> warnings,
                  int methods, int tokens, long ms) {}

    static Report execute(String title, String key, Snapshot base, Snapshot head, Suite suite, String mode) throws Exception {
        long start=System.nanoTime();
        var a=index(base.production());
        var b=index(head.production());
        var impact=compare(a,b);
        var nodes=new ArrayList<Node>();
        impact.depth().forEach((id,depth) -> {
            Method m=b.methods().getOrDefault(id,a.methods().get(id));
            String source=m.body().strip();
            boolean existed=a.methods().containsKey(id), present=b.methods().containsKey(id);
            String old=depth==0 && existed?a.methods().get(id).body().strip():"";
            String kind=depth!=0?"caller":!present?"removed":!existed?"added":"modified";
            nodes.add(new Node(id,m.file(),m.start(),depth,present?source.substring(0,Math.min(source.length(),1600)):"",
                old.substring(0,Math.min(old.length(),1600)),kind));
        });
        var touched=new TreeSet<>(base.files().keySet());
        touched.addAll(head.files().keySet());
        touched.removeIf(p -> Objects.equals(base.files().get(p),head.files().get(p)));
        var warnings=new ArrayList<String>();
        for(String err:a.diagnostics()) warnings.add("Base: "+err);
        for(String err:b.diagnostics()) warnings.add("Head: "+err);
        if(!warnings.isEmpty()) warnings.add("Compiler diagnostics may make this call graph incomplete.");
        if(!touched.isEmpty() && nodes.isEmpty()) warnings.add("No method change resolved. Inspect fields, types and test edits manually.");
        var runs=new ArrayList<Run>();
        var attempts=new ArrayList<Edit>();
        var repairs=new Repairs(mode,head.files(),b,impact);
        String runner=suite==null?"Static analysis":suite instanceof Examples?"Bundled JVM":"Docker";
        String status="analyzed", summary="Review the affected methods. Tests were not requested.";
        String patch="";
        if(suite!=null) {
            if(!base.tests().equals(head.tests())) {
                status="blocked"; summary="Test sources changed. Review them separately before trusting a repair.";
            } else if(!warnings.isEmpty() && (!a.diagnostics().isEmpty() || !b.diagnostics().isEmpty())) {
                status="blocked"; summary="Resolve the compiler diagnostics before testing or proposing changes.";
            } else if(names(base.files()).isEmpty()) {
                status="blocked"; summary="There are no supported test entry points in the base revision.";
            } else {
                var baseline=suite.test("Base",base.files());
                runs.add(baseline);
                if(!baseline.ok()) {
                    status="blocked"; summary="The base already fails. This change cannot be blamed for that failure.";
                } else {
                    var current=suite.test("Pull request",head.files());
                    runs.add(current);
                    if(current.ok() && baseline.comparable(current)) {
                        status="passed"; summary="The same checks passed on both revisions. No repair was needed.";
                    } else {
                        status="failed"; summary="A check failed on the pull request. No passing patch was found.";
                        String feedback=current.errors();
                        if(mode.equals("ranked")) RepairRanker.sort(repairs.candidates,base.files(),feedback);
                        for(int n=1;n<=3 && !mode.equals("none");n++) {
                            Edit edit;
                            try { edit=repairs.next(feedback); }
                            catch(Exception e) {warnings.add("Repair provider unavailable: "+e.getClass().getSimpleName()); break;}
                            if(edit==null || attempts.contains(edit)) {
                                if(mode.equals("rules") || mode.equals("ranked")) break;
                                feedback+="\nInvalid or duplicate edit. Try a different line or operator.";
                                continue;
                            }
                            attempts.add(edit);
                            var modified=Repairs.apply(head.files(),edit);
                            var verify=suite.test("Candidate "+attempts.size(),modified);
                            runs.add(verify);
                            if(verify.ok() && baseline.comparable(verify)) {
                                status="repaired";
                                summary="A one-line change passed the original checks. Review it before merging.";
                                patch=Repairs.patch(head.files().get(edit.file()),edit);
                                break;
                            }
                            feedback="Previous attempt: "+edit.after()+"\n"+verify.errors();
                        }
                    }
                }
            }
        }
        return new Report(title,key,base.revision(),head.revision(),status,summary,runner,mode,
            new ArrayList<>(touched),nodes,impact.edges(),findings(a,b,impact),runs,attempts,patch,warnings,b.methods().size(),repairs.tokens,elapsed(start));
    }
}
