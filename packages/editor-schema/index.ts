import { Schema } from 'prosemirror-model';
export interface EditorNode {type:string;attrs?:Record<string,unknown>;text?:string;marks?:{type:string;attrs?:Record<string,unknown>}[];content?:EditorNode[]}
const attrs={blockId:{default:null},textAlign:{default:null}};
export const schema=new Schema({nodes:{
  doc:{content:'block+'},text:{group:'inline'},paragraph:{group:'block',content:'inline*',attrs},heading:{group:'block',content:'inline*',attrs:{...attrs,level:{default:1}}},
  bulletList:{group:'block',content:'listItem+'},orderedList:{group:'block',content:'listItem+',attrs:{start:{default:1},type:{default:null}}},listItem:{content:'paragraph block*'},
  taskList:{group:'block',content:'taskItem+'},taskItem:{content:'paragraph block*',attrs:{checked:{default:false}}},blockquote:{group:'block',content:'block+'},
  codeBlock:{group:'block',content:'text*',marks:'',attrs:{language:{default:null}}},horizontalRule:{group:'block'},hardBreak:{inline:true,group:'inline'},
  table:{group:'block',content:'tableRow+'},tableRow:{content:'(tableCell|tableHeader)+'},tableCell:{content:'block+',attrs:{colspan:{default:1},rowspan:{default:1},colwidth:{default:null}}},tableHeader:{content:'block+',attrs:{colspan:{default:1},rowspan:{default:1},colwidth:{default:null}}},
  image:{group:'block',atom:true,attrs:{assetId:{default:null},alt:{default:''},caption:{default:''}}},audio:{group:'block',atom:true,attrs:{assetId:{default:null},title:{default:'Audio recording'},duration:{default:0}}},file:{group:'block',atom:true,attrs:{assetId:{default:null}}},pageLink:{group:'block',atom:true,attrs:{pageId:{default:null}}},databaseView:{group:'block',atom:true,attrs:{databaseId:{default:null},viewId:{default:null}}},
},marks:{bold:{},italic:{},underline:{},strike:{},code:{},link:{attrs:{href:{},target:{default:null},rel:{default:null},class:{default:null}},inclusive:false},textStyle:{attrs:{color:{default:null},fontFamily:{default:null},fontSize:{default:null}}},highlight:{attrs:{color:{default:null}}}}});
export const EMPTY_DOCUMENT:EditorNode={type:'doc',content:[{type:'paragraph'}]};
export function validateDocument(input:unknown):EditorNode {
  if(JSON.stringify(input).length>1048576)throw new Error('Document exceeds 1 MB.');
  let count=0;
  function visit(n:EditorNode,depth:number,inTable:boolean){
    if(!n||typeof n!=='object'||++count>10000||depth>40||!schema.nodes[n.type])throw new Error('Invalid document schema.');
    if(n.attrs) {const spec=schema.nodes[n.type]!.spec.attrs??{};for(const key of Object.keys(n.attrs))if(!(key in spec))throw new Error('Unknown node attribute.');}
    if(n.type==='heading'&&![1,2,3].includes(Number(n.attrs?.level??1)))throw new Error('Invalid heading.');
    if(n.attrs?.textAlign!=null&&!['left','center','right','justify'].includes(String(n.attrs.textAlign)))throw new Error('Invalid alignment.');
    if(['image','file','audio'].includes(n.type)&&typeof n.attrs?.assetId!=='string')throw new Error('Asset ID required.');
    if(n.type==='audio') {
      if(!(n.attrs?.assetId as string).trim()||(n.attrs?.assetId as string).length>128)throw new Error('Invalid audio asset ID.');
      if(n.attrs?.title!==undefined&&(typeof n.attrs.title!=='string'||n.attrs.title.length>255))throw new Error('Invalid audio title.');
      if(n.attrs?.duration!==undefined&&(typeof n.attrs.duration!=='number'||!Number.isFinite(n.attrs.duration)||n.attrs.duration<0))throw new Error('Invalid audio duration.');
    }
    if(n.type==='pageLink'&&typeof n.attrs?.pageId!=='string')throw new Error('Page ID required.');
    if(n.type==='databaseView'&&(typeof n.attrs?.databaseId!=='string'||typeof n.attrs?.viewId!=='string'))throw new Error('Database reference required.');
    if(n.type==='table'&&(inTable||(n.content?.length??0)>100))throw new Error('Invalid table size/nesting.');
    if(n.type==='tableRow'&&(n.content?.length??0)>20)throw new Error('Too many columns.');
    if(['tableCell','tableHeader'].includes(n.type)&&(Number(n.attrs?.colspan??1)!==1||Number(n.attrs?.rowspan??1)!==1))throw new Error('Merged cells are unsupported.');
    for(const m of n.marks??[]) {
      if(!schema.marks[m.type])throw new Error('Unknown mark.');
      for(const key of Object.keys(m.attrs??{}))if(!(key in (schema.marks[m.type]!.spec.attrs??{})))throw new Error('Unknown mark attribute.');
      if(m.type==='link'){const href=String(m.attrs?.href??'');if(!/^(https?:|mailto:|\/app\/pages\/)/i.test(href))throw new Error('Unsafe link.');}
      if(m.type==='textStyle'||m.type==='highlight'){
        const a=m.attrs??{};
        if(a.color!=null&&!/^(#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]{1,24})$/i.test(String(a.color)))throw new Error('Invalid color.');
        if(a.fontSize!=null&&!/^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/.test(String(a.fontSize)))throw new Error('Invalid font size.');
        if(a.fontFamily!=null&&!/^[\w\s,.'"-]{1,200}$/.test(String(a.fontFamily)))throw new Error('Invalid font family.');
      }
    }
    for(const child of n.content??[])visit(child,depth+1,inTable||n.type==='table');
  }
  visit(input as EditorNode,0,false);schema.nodeFromJSON(input).check();return input as EditorNode;
}
export function plainText(n:EditorNode):string {if(['pageLink','databaseView','image','file','audio'].includes(n.type))return '';return (n.text??'')+(n.content??[]).map(plainText).join(['paragraph','heading'].includes(n.type)?'':'\n');}
export function markdown(n:EditorNode):string {
  const content=(n.content??[]).map(markdown).join(['paragraph','heading'].includes(n.type)?'':'\n');
  if(n.type==='text'){let text=Array.from(n.text??'').map(ch=>'\\`*_{}[]<>'.includes(ch)?`\\${ch}`:ch).join('');for(const m of n.marks??[]){if(m.type==='bold')text=`**${text}**`;if(m.type==='italic')text=`*${text}*`;if(m.type==='code')text='`'+text.replaceAll('`','\\`')+'`';if(m.type==='link')text=`[${text}](${String(m.attrs?.href).replace(/[()]/g,encodeURIComponent)})`;}return text;}
  if(n.type==='heading')return `${'#'.repeat(Number(n.attrs?.level??1))} ${content}\n`;
  if(n.type==='codeBlock')return `\n\`\`\`\n${plainText(n)}\n\`\`\`\n`;
  if(n.type==='horizontalRule')return '\n---\n';
  if(n.type==='listItem')return `- ${content}`;if(n.type==='taskItem')return `- [${n.attrs?.checked?'x':' '}] ${content}`;
  if(n.type==='blockquote')return content.split('\n').map(x=>`> ${x}`).join('\n');
  if(n.type==='table')return `\n[Table — use Renote JSON for full fidelity]\n${content}\n`;
  if(n.type==='image'||n.type==='file'||n.type==='audio')return `[${n.type}: ${String(n.attrs?.assetId)} — authenticated asset]`;
  if(n.type==='pageLink')return `[Page reference: ${String(n.attrs?.pageId)}]`;
  if(n.type==='databaseView')return `[Database reference: ${String(n.attrs?.databaseId)} / ${String(n.attrs?.viewId)}]`;
  return content;
}
