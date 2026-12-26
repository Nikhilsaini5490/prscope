import {EditorState, StateEffect,StateField} from '@codemirror/state';
import {EditorView,lineNumbers,drawSelection,highlightActiveLineGutter,keymap,Decoration} from '@codemirror/view';
import {HighlightStyle,syntaxHighlighting,bracketMatching,indentUnit} from '@codemirror/language';
import {defaultKeymap,history,historyKeymap,indentWithTab} from '@codemirror/commands';
import {java} from '@codemirror/lang-java';
import {tags as t} from '@lezer/highlight';

const colors=HighlightStyle.define([
  {tag:[t.keyword,t.modifier,t.controlKeyword],color:'#cdadfa'},
  {tag:[t.string,t.character],color:'#f2ce96'},
  {tag:[t.comment],color:'#90aaa5',fontStyle:'italic'},
  {tag:[t.typeName,t.className,t.standard(t.name)],color:'#77dfd4'},
  {tag:[t.function(t.variableName),t.function(t.propertyName),t.definition(t.variableName)],color:'#8ec8ff'},
  {tag:[t.number,t.bool,t.null],color:'#ffd095'},
  {tag:[t.operator,t.compareOperator],color:'#a4e6cb'}
]);
const theme=EditorView.theme({
  '&':{backgroundColor:'#152224',color:'#edf5f2',height:'100%',fontSize:'14px'},
  '.cm-scroller':{fontFamily:'var(--mono)',fontSize:'inherit',lineHeight:'1.7',overflow:'auto'},
  '.cm-content':{padding:'14px 0',caretColor:'#87efbc'},
  '.cm-line':{padding:'0 16px 0 13px'},
  '.cm-gutters':{backgroundColor:'#152224',color:'#819593',borderRight:'1px solid #2c393b'},
  '.cm-lineNumbers .cm-gutterElement':{padding:'0 11px 0 13px',fontSize:'13px',minWidth:'43px'},
  '.cm-activeLineGutter':{color:'#dce9e7',backgroundColor:'#233639'},
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection':{backgroundColor:'#365859 !important'},
  '.cm-cursor':{borderLeftColor:'#b9ffdf'},
  '&.cm-focused':{outline:'none'},
  '.changedOld':{backgroundColor:'#472d33',boxShadow:'inset 3px 0 #d68689'},
  '.changedNew':{backgroundColor:'#1b4439',boxShadow:'inset 3px 0 #7ae4b3'},
},{dark:true});

const decorate=StateEffect.define();
const marks=StateField.define({
  create:()=>Decoration.none,
  update(value,tr){
    let set=tr.docChanged?Decoration.none:value;
    for(const e of tr.effects)if(e.is(decorate))set=e.value;
    return set;
  },
  provide:f=>EditorView.decorations.from(f)
});
export function createEditor(parent,doc,label,changed) {
  return new EditorView({parent,state:EditorState.create({doc,extensions:[
    lineNumbers(),history(),drawSelection(),highlightActiveLineGutter(),bracketMatching(),java(),theme,syntaxHighlighting(colors),
    keymap.of([...defaultKeymap,...historyKeymap,indentWithTab]),indentUnit.of('    '),marks,
    EditorView.contentAttributes.of({'aria-label':label,spellcheck:'false',autocapitalize:'off'}),
    EditorView.updateListener.of(update=>{if(update.docChanged)changed(update.state.doc.toString())})
  ]})});
}
export function decorateChanges(a,b){
  const d1=a.state.doc,d2=b.state.doc;
  let first=1,endA=d1.lines,endB=d2.lines;
  while(first<=Math.min(endA,endB)&&d1.line(first).text===d2.line(first).text)first++;
  while(endA>=first&&endB>=first&&d1.line(endA).text===d2.line(endB).text){endA--;endB--}
  for(const [editor,end,cls] of [[a,endA,'changedOld'],[b,endB,'changedNew']]){
    const lines=[];
    if(end-first<80)for(let i=first;i<=end;i++){
      if(d1.lines===d2.lines&&d1.line(i).text===d2.line(i).text)continue;
      lines.push(Decoration.line({class:cls}).range(editor.state.doc.line(i).from));
    }
    editor.dispatch({effects:decorate.of(Decoration.set(lines))});
  }
}
