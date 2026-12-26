package dev.prscope;

import java.util.*;
import java.util.stream.Collectors;
import java.util.regex.Pattern;

/** Serialization of the small, fixed report schema plus non-streaming inference response fields. */
final class Json {
    static String encode(Object x) {
        if(x==null) return "null";
        if(x instanceof String s) {
            var b=new StringBuilder("\"");
            for (char c:s.toCharArray()) {
                switch(c) {
                    case '\n' -> b.append("\\n");
                    case '\r' -> b.append("\\r");
                    case '\t' -> b.append("\\t");
                    case '\\','"' -> b.append('\\').append(c);
                    default -> {if(c<32) b.append(String.format("\\u%04x",(int)c)); else b.append(c);}
                }
            }
            return b.append('"').toString();
        }
        if(x instanceof Number || x instanceof Boolean) return x.toString();
        if(x instanceof Collection<?> a) return a.stream().map(Json::encode).collect(Collectors.joining(",","[","]"));
        if(x instanceof Map<?,?> m) return m.entrySet().stream().map(e -> encode(e.getKey().toString())+":"+encode(e.getValue()))
            .collect(Collectors.joining(",","{","}"));
        if(x instanceof Record r) {
            var m=new LinkedHashMap<String,Object>();
            try {
                for(var c:r.getClass().getRecordComponents()) m.put(c.getName(), c.getAccessor().invoke(r));
            } catch(ReflectiveOperationException e) {throw new IllegalStateException(e);}
            return encode(m);
        }
        throw new IllegalArgumentException("Unknown report field");
    }
    static String response(String json) {return stringField(json,"response");}
    static String stringField(String json, String key) {
        var match=Pattern.compile("\""+Pattern.quote(key)+"\"\\s*:\\s*\"").matcher(json);
        if(!match.find()) throw new IllegalArgumentException("Missing inference field "+key);
        var text=new StringBuilder();
        for(int i=match.end();i<json.length();i++) {
            char c=json.charAt(i);
            if(c=='"') return text.toString();
            if(c!='\\') text.append(c);
            else {
                char e=json.charAt(++i);
                switch(e) {
                    case 'r' -> text.append('\r');
                    case 't' -> text.append('\t');
                    case 'n' -> text.append('\n');
                    case 'u' -> {text.append((char)Integer.parseInt(json.substring(i+1,i+5),16)); i+=4;}
                    case '"','/','\\' -> text.append(e);
                    default -> throw new IllegalArgumentException("Unsupported response escape.");
                }
            }
        }
        throw new IllegalArgumentException("Incomplete response.");
    }
    static int counter(String json,String key) {
        var m=Pattern.compile("\""+key+"\"\\s*:\\s*(\\d+)").matcher(json);
        return m.find()?Integer.parseInt(m.group(1)):0;
    }
}
