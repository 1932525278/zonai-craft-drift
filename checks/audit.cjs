// node --expose-internals checks/audit.cjs (optional development check)
const acorn=require('internal/deps/acorn/acorn/dist/acorn'),walk=require('internal/deps/acorn/acorn-walk/dist/walk');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const asts=new Map();
function parse(file){
 if(!asts.has(file))asts.set(file,acorn.parse(fs.readFileSync(file,'utf8'),{ecmaVersion:'latest',sourceType:'module',locations:true}));
 return asts.get(file);
}
const globals=new Set(['window','document','performance','localStorage','innerWidth','innerHeight','devicePixelRatio',
'matchMedia','addEventListener','requestAnimationFrame','HTMLButtonElement','setTimeout','clearTimeout','Object','Math',
'Float32Array','Uint32Array','String','Array','Number','JSON','Map','Set','Infinity','undefined']);
const html=fs.readFileSync('index.html','utf8'),issues=[];
for(const name of fs.readdirSync('src').filter(f=>f.endsWith('.js'))){
 const file=path.resolve('src',name),ast=parse(file);
 const scopes=new Map(),uses=[];
 const decl=(node,scope)=>{
   if(!node)return;
   if(node.type==='ObjectPattern')return node.properties.forEach(p=>decl(p.value||p.argument,scope));
   if(node.type==='ArrayPattern')return node.elements.forEach(el=>decl(el,scope));
   if(node.type==='RestElement')return decl(node.argument,scope);
   if(node.type==='AssignmentPattern')return decl(node.left,scope);
   if(!scopes.has(scope))scopes.set(scope,new Set());
   scopes.get(scope).add(node.name);
 };
 const block=anc=>anc.findLast(a=>['BlockStatement','Program','ForStatement','ForOfStatement','ForInStatement','SwitchStatement'].includes(a.type));
 const params=(n,anc)=>{n.params.forEach(el=>decl(el,n));if(n.id)decl(n.id,block(anc))};
 walk.ancestor(ast,{
   VariableDeclarator(n,anc){decl(n.id,block(anc))},
   ClassDeclaration(n,anc){decl(n.id,block(anc))},
   FunctionDeclaration:params,FunctionExpression:params,ArrowFunctionExpression:params,
   CatchClause(n){decl(n.param,n)},
   ImportDeclaration(n){
     assert.match(n.source.value,/^\.{1,2}\//);
     const target=path.resolve('src',n.source.value);
     const other=parse(target);
     const exports=other.body.filter(b=>b.type==='ExportNamedDeclaration').flatMap(b=>
       [...b.specifiers.map(x=>x.exported.name),b.declaration?.id?.name,...(b.declaration?.declarations||[]).map(x=>x.id.name)]);
     for(const spec of n.specifiers){
       decl(spec.local,ast);
       if(spec.imported)assert.ok(exports.includes(spec.imported.name),name+' broken import '+spec.imported.name);
       else assert.ok(['vendor/three.module.min.js','vendor/rapier.mjs'].some(f=>target===path.resolve(f)));
     }
   },
   Identifier(n,anc){uses.push([n,[...anc]])},
   CallExpression(n){
     if((n.callee.name==='$'||n.callee.property?.name==='getElementById')&&n.arguments[0]?.type==='Literal')
       assert.ok(html.includes('id="'+n.arguments[0].value+'"'),n.arguments[0].value);
   }
 });
 for(const [id,stack] of uses){
   if(!globals.has(id.name)&&!stack.some(a=>scopes.get(a)?.has(id.name)))issues.push([name,id.name,id.loc.start.line]);
 }
 console.log(name,uses.length,'uses');
}
assert.deepEqual(issues,[]);console.log('OK');
