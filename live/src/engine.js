import {parser} from "@lezer/java";

// This worker interprets a restricted expression tree. Source is never executed as script.
const clean=s=>s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
const kids=n=>{
  const a=[];
  for(let t=n?.firstChild;t;t=t.nextSibling) if(!t.name.endsWith('Comment'))a.push(t);
  return a;
};
function walk(root,fn){
  const stack=[root];
  while(stack.length){
    const n=stack.pop();
    if(fn(n)===false) continue;
    for(let a=n.lastChild;a;a=a.prevSibling)stack.push(a);
  }
}
const child=(n,name)=>n?.getChild(name);
const flip=new Map([['>','>='],['>=','>'],['<','<='],['<=','<'],['==','!='],['!=','==']]);
const typeDecl=/^(Class|Record|Enum|Interface)Declaration$/;
const argumentsOf=n=>kids(child(n,'ArgumentList')).filter(c=>!['(',')',','].includes(c.name));
const take=(s,n)=>n?s.slice(n.from,n.to):'';
function canonical(s,n){
  const out=[];
  walk(n,t=>{if(t.name.endsWith('Comment'))return false;if(!t.firstChild)out.push(take(s,t))});
  return JSON.stringify(out);
}
function location(text,idx){return text.slice(0,idx).split('\n').length}
function identifier(s,n){return take(s,child(n,'Definition'))}
// Lezer can read adjacent generic closing brackets as a shift operator.
// Retry only after a parse error, on lines with nested type arguments.
// The normalized version is restricted to static analysis and never patched.
function staticInput(source,side){
  try{return parseInput(source,side)}
  catch(error){
    if(!error.message.startsWith('Check the '))throw error;
    const normalized=source.split('\n').map(line=>{
      if(!line.includes('>>')||line.includes('"')||line.includes("'")||line.includes('//')||line.includes('/*'))return line;
      return line.replace(/\b[A-Z][\w$]*\s*<[\w$.,? \t@[\]]{0,180}<[\w$.,? \t<>@[\]]{0,260}?>{2,}(?![=>])/g,
        type=>type.replace(/>{2,}/g,closers=>closers.split('').join(' ')));
    }).join('\n');
    if(normalized===source)throw error;
    const index=parseInput(normalized,side);
    index.normalized=true;
    return index;
  }
}
function parseInput(source,side){
  if(!source.trim())throw Error('Add Java code to both editors before running a review.');
  if(source.length>120000)throw Error('Choose a smaller file. Each editor accepts up to 120,000 characters.');
  let s=source,tree=parser.parse(s),offset=0;
  if(!kids(tree.topNode).some(n=>typeDecl.test(n.name))){
    s='class Snippet {\n'+source+'\n}';offset=1;tree=parser.parse(s);
  }
  const methods=new Map(), types=[],fields=new Map(), classSignatures=[];
  let firstError;
  walk(tree.topNode,n=>{
    if(n.type.isError){firstError??=n;return false}
    if(typeDecl.test(n.name))types.push(identifier(s,n));
    if(n.name==='FieldDeclaration'){
      classSignatures.push(canonical(s,n));
      const v=child(n,'VariableDeclarator'),literal=kids(v)[2],mods=take(s,child(n,'Modifiers'));
      if(v&&['IntegerLiteral','BooleanLiteral'].includes(literal?.name)&&/\bfinal\b/.test(mods)&&/\bstatic\b/.test(mods)){
        const owner=identifier(s,n.parent.parent);
        fields.set(owner+'.'+identifier(s,v),literal);
      }
    }
    if(n.name!=='MethodDeclaration')return;
    if(methods.size>=400)throw Error('Limit the review to 400 methods per version.');
    const owner=identifier(s,n.parent.parent), name=identifier(s,n);
    const params=kids(child(n,'FormalParameters')).filter(t=>/Parameter$/.test(t.name)).map(t=>{
      const type=kids(t).filter(k=>!['Definition','Modifiers'].includes(k.name)).map(k=>take(s,k)).join('');
      return {name:identifier(s,t),type};
    });
    const id=owner+'#'+name+'('+params.map(p=>p.type).join(',')+')';
    if(methods.has(id))throw Error('Duplicate method signature in '+side+': '+id);
    const m={id,owner,name,params,returnType:take(s,child(n,'PrimitiveType')),block:child(n,'Block'),
      source:take(s,n),line:location(s,n.from)-offset,signature:canonical(s,n),calls:new Set(),comparisons:[],tokens:[]};
    walk(n,k=>{
      if(k.type.isError)firstError??=k;
      if(k.name==='MethodInvocation')m.tokens.push(k);
      if(k.name==='BinaryExpression'){
        const [a,op,b]=kids(k),operator=take(s,op);
        if(flip.has(operator)&&b)m.comparisons.push({op:operator,from:op.from,to:op.to,line:location(s,op.from)-offset,
          left:take(s,a),right:take(s,b),expr:take(s,k)});
      }
    });
    methods.set(id,m);
    return false;
  });
  if(firstError)throw Error(`Check the ${side} near line ${Math.max(1,location(s,firstError.from)-offset)}. Use a complete Java class or method.`);
  if(!methods.size&&offset)throw Error('No Java method found in the '+side+'. Paste a complete method or class.');
  const all=[...methods.values()];
  function resolve(n,m){
    const name=take(s,child(n,'MethodName')),args=argumentsOf(n),parts=kids(n);
    let owner=m.owner;
    if(parts.length>2){
      if(parts[0].name==='Identifier') {
        const qualifier=take(s,parts[0]);
        owner=m.params.find(p=>p.name===qualifier)?.type||qualifier;
      } else if(parts[0].name==='ObjectCreationExpression')owner=take(s,child(parts[0],'TypeName'));
      else if(parts[0].name!=='this')return null;
    }
    const possible=all.filter(x=>x.owner===owner&&x.name===name&&x.params.length===args.length);
    if(possible.length===1)return possible[0];
    const types=args.map(arg=>arg.name==='IntegerLiteral'?'int':arg.name==='BooleanLiteral'?'boolean':
      arg.name==='StringLiteral'?'String':m.params.find(p=>p.name===take(s,arg))?.type);
    const exact=possible.filter(x=>x.params.every((p,i)=>p.type===types[i]));
    return exact.length===1?exact[0]:null;
  }
  for(const m of all)for(const call of m.tokens){
    const target=resolve(call,m);
    if(target)m.calls.add(target.id);
  }
  return {s,methods,all,fields,resolve,offset,prefix:s.length-source.length-(offset?2:0),
    classSignatures:JSON.stringify(classSignatures),file:(types[0]||'Review')+'.java'};
}

function graph(a,b,file){
  const methods=new Map([...a.methods,...b.methods]);
  const changed=[...methods.keys()].filter(id=>a.methods.get(id)?.signature!==b.methods.get(id)?.signature);
  const incoming=new Map(),depth=new Map(changed.map(id=>[id,0])),queue=[...changed],edges=[];
  for(const m of [...a.all,...b.all])for(const target of m.calls){
    if(!incoming.has(target))incoming.set(target,new Set());
    incoming.get(target).add(m.id);
  }
  for(let i=0;i<queue.length;i++){
    const callee=queue[i];
    for(const caller of incoming.get(callee)||[]){
      edges.push({caller,callee});
      if(!depth.has(caller)){depth.set(caller,depth.get(callee)+1);queue.push(caller)}
    }
  }
  const nodes=queue.map(id=>{
    const m=methods.get(id),old=a.methods.get(id),now=b.methods.get(id);
    return {id,file,line:m.line,depth:depth.get(id),source:now?.source||'',previous:depth.get(id)===0?old?.source:'',
      kind:depth.get(id)?'caller':!old?'added':!now?'removed':'modified'};
  });
  const findings=[],changes=[];
  for(const id of changed){
    const old=a.methods.get(id),now=b.methods.get(id);
    if(!old||!now)continue;
    for(const [i,c] of now.comparisons.entries()){
      const prev=old.comparisons[i];
      if(!prev||prev.op===c.op||prev.left!==c.left)continue;
      const same=prev.right===c.right;
      const literal=/^\d{1,9}$/.test(c.right)?Number(c.right):null;
      const advice=literal!==null?`Try ${literal-1}, ${literal} and ${literal+1} to check which side includes the boundary.`:
        'Check the result at equality and on both sides of the boundary.';
      findings.push({id,line:c.line,from:prev.expr,to:c.expr,advice});
      if(flip.get(c.op)===prev.op) changes.push({...c,replace:prev.op,same,id});
    }
  }
  return {nodes,edges,findings,changes};
}

function fail(message){throw Error(message)}
function integer(x){if(!Number.isInteger(x))fail('Expected an int value.');return x|0}
function bool(x){if(typeof x!=='boolean')fail('Expected a boolean condition.');return x}
function readValue(raw){
  if(raw==='true'||raw==='false')return raw==='true';
  if(!/^-?(0|[1-9]\d*)$/.test(raw)||Number(raw)>2147483647||Number(raw)<-2147483648)
    fail('Use decimal 32-bit integers or true and false.');
  return Number(raw);
}
function checksOf(raw){
  const rows=raw.split('\n').map(s=>s.trim()).filter(Boolean);
  if(rows.length>20)fail('Enter up to 20 checks.');
  return rows.map((line,i)=>{
    const match=line.match(/^(?:([A-Za-z_$][\w$]*)\.)?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*={1,2}\s*(-?\d+|true|false)$/);
    if(!match)fail(`Check ${i+1} needs a call and an expected result, such as fee(500) = 0.`);
    const args=match[3].trim()?match[3].split(',').map(a=>readValue(a.trim())):[];
    return {owner:match[1],name:match[2],args,expected:readValue(match[4]),label:line};
  });
}

// Deliberately small, bounded AST evaluator. No eval, external calls, reflection or user I/O.
function evaluate(index,test){
  const {s,fields,resolve}=index;
  let fuel=3000;
  const tick=()=>{if(--fuel<0)fail('Expression limit reached.')};
  const typeOf=x=>typeof x==='boolean'?'boolean':'int';
  function invoke(m,args,depth){
    if(depth>14)fail('Method nesting limit reached.');
    if(!m||!m.block||!['int','boolean'].includes(m.returnType))fail('Checks support methods returning int or boolean.');
    const locals=new Map();
    m.params.forEach((p,i)=>{
      if(typeOf(args[i])!==p.type)fail('Checks support int and boolean parameters.');
      locals.set(p.name,args[i]);
    });
    function expr(n){
      tick();
      if(!n)fail('Missing expression.');
      const items=kids(n),raw=take(s,n);
      switch(n.name){
        case 'IntegerLiteral':case 'BooleanLiteral':return readValue(raw.replaceAll('_',''));
        case 'Identifier':{
          if(locals.has(raw))return locals.get(raw);
          const literal=fields.get(m.owner+'.'+raw);
          if(literal)return expr(literal);
          fail('Unknown or unsupported variable '+raw+'.');
          break;
        }
        case 'ParenthesizedExpression':return expr(items[1]);
        case 'UnaryExpression':{
          const value=expr(items[1]),operator=take(s,items[0]);
          if(operator==='!')return !bool(value);
          if(operator==='-')return -integer(value)|0;
          if(operator==='+')return integer(value);
          fail('Unsupported unary operator.');break;
        }
        case 'TernaryExpression':return bool(expr(items[0]))?expr(items[2]):expr(items[4]);
        case 'BinaryExpression':{
          const l=expr(items[0]),op=take(s,items[1]);
          if(op==='&&')return bool(l)&&bool(expr(items[2]));
          if(op==='||')return bool(l)||bool(expr(items[2]));
          const r=expr(items[2]);
          if(op==='=='||op==='!='){
            if(typeof l!==typeof r)fail('Incompatible comparison.');
            return op==='=='?l===r:l!==r;
          }
          integer(l);integer(r);
          switch(op){
            case '<': return l<r; case '>':return l>r; case '<=':return l<=r;case '>=':return l>=r;
            case '+':return (l+r)|0;case '-':return (l-r)|0;case '*':return Math.imul(l,r);
            case '/':case '%':if(!r)fail('Division by zero.');return (op==='/'?l/r:l%r)|0;
            default:fail('Unsupported binary operator.');
          }
          break;
        }
        case 'MethodInvocation':{
          const target=resolve(n,m);
          if(!target)fail('Checks can only call an unambiguous method in this input.');
          if(items.length>2 && !['Identifier','this'].includes(items[0].name)) fail('Object creation is outside the evaluator.');
          return invoke(target,argumentsOf(n).map(expr),depth+1);
        }
        default:fail('Unsupported expression: '+n.name+'.');
      }
    }
    function statement(n){
      tick();
      const parts=kids(n);
      switch(n.name){
        case 'Block':{
          for(const c of parts.slice(1,-1)){
            const v=statement(c);if(v!==undefined)return v;
          }
          break;
        }
        case 'LocalVariableDeclaration':{
          const vs=parts.filter(k=>k.name==='VariableDeclarator');
          if(!['int','boolean'].includes(take(s,child(n,'PrimitiveType'))))fail('Only int and boolean locals are supported.');
          for(const decl of vs){
            const name=identifier(s,decl);
            if(locals.has(name))fail('Duplicate variable name.');
            const val=expr(kids(decl)[2]);
            if(typeOf(val)!==take(s,child(n,'PrimitiveType')))fail('Incompatible local variable.');
            locals.set(name,val);
          }
          break;
        }
        case 'IfStatement':
          if(bool(expr(parts[1])))return statement(parts[2]);
          if(parts[4])return statement(parts[4]);
          break;
        case 'ReturnStatement':return expr(parts[1]);
        default:fail('Unsupported statement: '+n.name+'.');
      }
    }
    const result=statement(m.block);
    if(result===undefined||typeOf(result)!==m.returnType)fail('Expected a matching return value.');
    return result;
  }
  const possible=index.all.filter(m=>m.name===test.name&&(!test.owner||test.owner===m.owner)&&m.params.length===test.args.length&&m.params.every((p,i)=>typeOf(test.args[i])===p.type));
  if(possible.length!==1)fail('No unique int/boolean method named '+test.name+' matches these arguments.');
  return invoke(possible[0],test.args,0);
}
function run(index,checks,label){
  const start=performance.now();
  const results=checks.map(t=>{
    try{
      const actual=evaluate(index,t);
      return {name:t.label,passed:actual===t.expected,actual,expected:t.expected,detail:`Expected ${t.expected}, got ${actual}.`};
    }catch(e){return {name:t.label,passed:false,unsupported:true,detail:e.message}}
  });
  return {label,checks:results,ms:Math.round((performance.now()-start)*100)/100};
}
const passes=r=>r.checks.length&&r.checks.every(c=>c.passed);
function patchText(file,source,edit){
  const lines=source.split('\n');
  if(source.endsWith('\n'))lines.pop();
  const start=Math.max(1,edit.line-3),end=Math.min(lines.length,edit.line+3),span=start+','+(end-start+1);
  let patch=`--- a/${file}\n+++ b/${file}\n@@ -${span} +${span} @@\n`;
  for(let n=start;n<=end;n++){
    const suffix=n===lines.length&&!source.endsWith('\n')?'\n\\ No newline at end of file\n':'\n';
    patch+=n===edit.line?'-'+edit.before+suffix+'+'+edit.after+suffix:' '+lines[n-1]+suffix;
  }
  return patch;
}
export function review({before,after,rankFeatures=false,scores=null,checks='',file='',title='',baseName='',headName=''}){
  const start=performance.now();
  before=clean(before);after=clean(after);
  const tests=checksOf(checks);
  const parse=tests.length?parseInput:staticInput;
  const a=parse(before,'original'),b=parse(after,'proposed version');
  if(!/^(?:[A-Za-z0-9_$.-]+\/)*[A-Za-z0-9_$-]+\.java$/.test(file)||file.split('/').some(p=>p==='..'||p==='.'))file=b.file;
  const {nodes,edges,findings,changes}=graph(a,b,file);
  const warnings=[],runs=[],attempts=[];
  if(a.normalized||b.normalized)warnings.push('Nested generic brackets were spaced for static parsing. Verify the original files with javac.');
  if(a.classSignatures!==b.classSignatures)warnings.push('A field declaration changed. Check its uses separately from the method graph.');
  let status='analyzed',summary=nodes.length?'Inspect the changed methods and their callers. Add expected results to test the behavior.':'No method changes found. Check field and type declarations separately.';
  let patch='',patched='';
  if(tests.length){
    const baseline=run(a,tests,'Original'),proposed=run(b,tests,'Proposed');
    runs.push(baseline,proposed);
    if([...baseline.checks,...proposed.checks].some(c=>c.unsupported)){
      status='blocked';summary='Some checks could not be evaluated. Open a run for details. No patch was generated.';
    }else if(!passes(baseline)){
      status='blocked';summary='The original code fails at least one expectation. Check the baseline before attempting repair.';
    }else if(passes(proposed)){
      status='passed';summary='Both versions met all supplied expectations.';
    }else{
      status='failed';summary='The proposed code failed one or more checks. No passing comparison fix was found.';
      if(rankFeatures && changes.length){
        const original=new Set(before.split('\n').map(s=>s.trim()));
        const log=proposed.checks.filter(c=>!c.passed).map(c=>c.name).join(' ').toLowerCase();
        const lines=after.split('\n');
        return {features:changes.slice(0,64).map(c=>{
          const line=lines[c.line-1]||'';
          const start=b.s.lastIndexOf('\n',c.from-1)+1;
          const fixed=line.slice(0,c.from-start)+c.replace+line.slice(c.to-start);
          const overlap=(line.toLowerCase().match(/[a-z_][a-z_0-9]*/g)||[]).some(w=>log.includes(w));
          return Number(original.has(fixed.trim()))+2*Number(original.has(line.trim()))+8*Number(overlap);
        })};
      }
      if(scores)changes.splice(0,changes.length,...changes.slice(0,scores.length).map((c,i)=>({...c,score:scores[i]})).sort((a,b)=>b.score-a.score));
      for(const change of changes.slice(0,3)){
        const candidate=b.s.slice(0,change.from)+change.replace+b.s.slice(change.to);
        const unwrapped=b.offset?candidate.slice(b.prefix,-2):candidate;
        const edit={file,line:change.line,before:after.split('\n')[change.line-1],after:unwrapped.split('\n')[change.line-1]};
        if(!edit.before||!edit.after)continue;
        attempts.push(edit);
        const validation=run(parseInput(unwrapped,'candidate'),tests,'Candidate '+attempts.length);
        runs.push(validation);
        if(passes(validation)){
          status='repaired';patched=unwrapped;patch=patchText(file,after,edit);
          summary=`A one-line repair passed all ${tests.length} supplied checks in the browser. Verify it with your project tests before merging.`;
          break;
        }
      }
    }
  }
  return {patched,report:{title:title||'Review of '+file.split('/').at(-1),key:'',base:baseName||'original',head:headName||'proposed',status,
    summary,runner:'Browser',engine:scores?'ranked':'rules',files:before===after?[]:[file],nodes,edges,findings,runs,attempts,patch,warnings,methods:b.methods.size,tokens:0,ms:Math.max(1,Math.round(performance.now()-start))}};
}

// Probe integer boundaries in both revisions. Original results are hypotheses,
// so the UI asks for review before adding any generated checks.
export function suggestChecks({before,after,checks=''}) {
  const a=parseInput(clean(before),'original'), b=parseInput(clean(after),'proposal');
  const existing=checksOf(checks), seen=new Set(), rows=[];
  let budget=100;
  for(const m of b.all){
    const old=a.methods.get(m.id);
    if(!old||m.params.length!==1||m.params[0].type!=='int'||!['boolean','int'].includes(m.returnType))continue;
    if(old.signature===m.signature&&a.classSignatures===b.classSignatures)continue;
    const arg=m.params[0].name;
    for(const c of [...m.comparisons,...old.comparisons]){
      const value=c.left===arg?c.right:c.right===arg?c.left:null;
      if(value===null)continue;
      for(const index of [a,b]){
        const constant=index.fields.get(m.owner+'.'+value);
        let limit;
        try{limit=readValue((constant?take(index.s,constant):value).replaceAll('_',''))}catch{continue}
        if(typeof limit!=='number')continue;
        for(const n of [limit-1,limit,limit+1]){
          if(n>2147483647||n< -2147483648)continue;
          const call=m.owner+'.'+m.name+'('+n+')';
          if(seen.has(call))continue;
          const included=existing.some(t=>(!t.owner||t.owner===m.owner)&&t.name===m.name&&t.args.length===1&&t.args[0]===n);
          seen.add(call);
          if(--budget<0)return rows;
          const test={owner:m.owner,name:m.name,args:[n]};
          try{
            const original=evaluate(a,test),proposed=evaluate(b,test);
            rows.push({call,original,proposed,included});
          }catch{continue}
          if(rows.length>=20)return rows;
        }
      }
    }
  }
  return rows;
}
