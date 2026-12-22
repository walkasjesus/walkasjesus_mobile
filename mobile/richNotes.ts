export type NoteRun = { text: string; bold: boolean; italic: boolean; underline: boolean };
export type NotesDocument = { blocks: { heading: boolean; runs: NoteRun[] }[] };
export type NotesEditorProps = {
  initial: NotesDocument; language: 'en' | 'nl'; readOnly?: boolean; onChange: (value: NotesDocument) => void; onError: () => void;
};

export function plainNotes(text: string): NotesDocument {
  return { blocks: text.split('\n').map((line) => ({ heading: false,
    runs: [{ text: line, bold: false, italic: false, underline: false }] })) };
}

export function parseNotes(value: unknown): NotesDocument {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 1 ||
    !('blocks' in value) || !Array.isArray(value.blocks) || value.blocks.length > 20001) {
    throw new Error('Invalid notes document');
  }
  let length = Math.max(0, value.blocks.length - 1);
  let runs = 0;
  for (const block of value.blocks) {
    if (!block || typeof block !== 'object' || Object.keys(block).length !== 2 ||
      typeof block.heading !== 'boolean' || !Array.isArray(block.runs)) {
      throw new Error('Invalid notes block');
    }
    for (const run of block.runs) {
      if (!run || typeof run !== 'object' || Object.keys(run).length !== 4 || typeof run.text !== 'string' || typeof run.bold !== 'boolean'
        || typeof run.italic !== 'boolean' || typeof run.underline !== 'boolean') throw new Error('Invalid notes formatting');
      length += run.text.length;
      runs += 1;
      if (length > 20000 || runs > 40000) throw new Error('Notes too long');
    }
  }
  return value as NotesDocument;
}

export function notesText(value: NotesDocument): string {
  return value.blocks.map((block) => block.runs.map((run) => run.text).join('')).join('\n');
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function editorHtml(value: NotesDocument, language: 'en' | 'nl', readOnly = false): string {
  const labels = language === 'nl' ? ['Vet', 'Cursief', 'Onderstrepen', 'Kop', 'Mijn aantekeningen']
    : ['Bold', 'Italic', 'Underline', 'Heading', 'Private notes'];
  const body = value.blocks.map((block) => {
    const tag = block.heading ? 'h2' : 'p';
    const text = block.runs.map((run) => {
      let html = escape(run.text).replace(/\n/g, '<br>');
      if (run.bold) html = `<b>${html}</b>`;
      if (run.italic) html = `<i>${html}</i>`;
      if (run.underline) html = `<u>${html}</u>`;
      if (block.heading && !run.bold) html = `<span style="font-weight:normal">${html}</span>`;
      return html;
    }).join('');
    return `<${tag}>${text || '<br>'}</${tag}>`;
  }).join('');
  return `<!doctype html><html lang="${language}"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<style>*{box-sizing:border-box}body{margin:0;color:#33332d;background:#fff;font:17px/1.5 system-ui}
nav{position:sticky;top:0;display:flex;gap:6px;padding:8px;background:#faf8f2;border-bottom:1px solid #d6cfbd;z-index:1}
button{min-width:44px;min-height:44px;border:1px solid #a99b7c;border-radius:6px;background:#fff;color:#705938;font:inherit}
button[aria-pressed=true]{background:#eee8d6}#editor{padding:16px;min-height:calc(100vh - 65px);outline:none;overflow-wrap:anywhere}
p{margin:0 0 12px}h2{font-size:1.4em;margin:10px 0}*:focus-visible{outline:2px solid #705938}</style></head>
<body><nav ${readOnly ? 'hidden style="display:none"' : ''} aria-label="${language === 'nl' ? 'Tekstopmaak' : 'Text formatting'}">${['bold', 'italic', 'underline', 'heading'].map((cmd, i) =>
    `<button type="button" data-command="${cmd}" aria-label="${labels[i]}" aria-pressed="false">${['<b>B</b>', '<i>I</i>', '<u>U</u>', 'H'][i]}</button>`).join('')}</nav>
<div id="editor" role="textbox" aria-label="${labels[4]}" aria-multiline="true" aria-readonly="${readOnly}" contenteditable="${!readOnly}">${body}</div>
<script>
const editor=document.getElementById('editor');
let selection=null;
function post(value){const data=JSON.stringify(value);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(data);else parent.postMessage(data,'*');}
function read(){
 const blocks=[];
 function runs(node,marks,out){
  if(node.nodeType===3){out.push({text:node.textContent,...marks});return;}
  if(node.nodeType!==1)return;
  const tag=node.tagName;
  if(tag==='BR'){out.push({text:'\\n',...marks});return;}
  const weight=node.style.fontWeight,italic=node.style.fontStyle,decoration=node.style.textDecorationLine;
  const next={bold:weight?(weight==='bold'||Number(weight)>=600):(marks.bold||tag==='B'||tag==='STRONG'||/^H[1-6]$/.test(tag)),
   italic:italic?italic==='italic':(marks.italic||tag==='I'||tag==='EM'),
   underline:decoration?decoration.includes('underline'):(marks.underline||tag==='U')};
  node.childNodes.forEach(child=>runs(child,next,out));
 }
 editor.childNodes.forEach(node=>{const out=[];runs(node,{bold:false,italic:false,underline:false},out);
  if(out.length===1&&out[0].text==='\\n')out[0].text='';
  blocks.push({heading:/^H[1-6]$/.test(node.nodeName),runs:out});});
 return {blocks};
}
function changed(){post({type:'notes',document:read()});}
document.execCommand('defaultParagraphSeparator',false,'p');
document.addEventListener('selectionchange',()=>{
 const s=getSelection();if(s.rangeCount&&editor.contains(s.anchorNode))selection=s.getRangeAt(0).cloneRange();
 document.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',
  String(button.dataset.command==='heading'?document.queryCommandValue('formatBlock')==='h2':document.queryCommandState(button.dataset.command))));
});
document.querySelectorAll('button').forEach(button=>{
 button.addEventListener('mousedown',event=>event.preventDefault());
 button.addEventListener('click',()=>{editor.focus();if(selection){const s=getSelection();s.removeAllRanges();s.addRange(selection);}
 const cmd=button.dataset.command;document.execCommand(cmd==='heading'?'formatBlock':cmd,false,
 cmd==='heading'?(document.queryCommandValue('formatBlock')==='h2'?'p':'h2'):null);changed();});
});
editor.addEventListener('input',changed);
editor.addEventListener('paste',event=>{event.preventDefault();document.execCommand('insertText',false,event.clipboardData.getData('text/plain'));});
editor.addEventListener('drop',event=>event.preventDefault());
window.addEventListener('error',()=>post({type:'error'}));
</script></body></html>`;
}
