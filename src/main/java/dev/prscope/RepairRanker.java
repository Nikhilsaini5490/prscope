package dev.prscope;

import java.util.*;
import java.util.regex.Pattern;
import static dev.prscope.Analyzer.Edit;

/** Logistic model trained by training/train.py. Only reorders existing edits. */
final class RepairRanker {
    static final double[] W = {6.57060895, -5.1263606, 3.07457571, 3.95898771};
    static final Pattern WORD = Pattern.compile("[a-zA-Z_][a-zA-Z_0-9]*");
    static Set<String> words(String s) {
        var result=new HashSet<String>();
        WORD.matcher(s.toLowerCase(Locale.ROOT)).results().forEach(m->result.add(m.group()));
        result.removeAll(Set.of("if","return","throw","new"));
        return result;
    }
    static void sort(List<Edit> edits,Map<String,String> base,String feedback) {
        var lines=new HashMap<String,Set<String>>();
        var tokens=words(feedback);
        var scores=new HashMap<Edit,Double>();
        for(var e:edits) {
            var original=lines.computeIfAbsent(e.file(),file->{
                var set=new HashSet<String>();
                base.getOrDefault(file,"").lines().map(String::strip).forEach(set::add);
                return set;
            });
            double score=0;
            if(original.contains(e.after().strip()))score+=W[0];
            if(original.contains(e.before().strip()))score+=W[1];
            if(feedback.contains(":"+e.line()+")"))score+=W[2];
            if(!Collections.disjoint(tokens,words(e.before())))score+=W[3];
            scores.put(e,score);
        }
        edits.sort(Comparator.comparingDouble((Edit e)->scores.get(e)).reversed());
    }
}
