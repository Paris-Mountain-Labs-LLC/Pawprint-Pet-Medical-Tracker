const fs = require("node:fs");
const files = ["icons","helpers","charts","care","dashboard","pet1","pet2","globalscreens","document-review","modals","vet-export","ai-settings","setup-wizard","App"];
const source = [
  'const React=require("react"), {createRoot}=require("react-dom/client");',
  'const provider=require("./data-access/http.cjs").createHTTP(); window.PawprintData=require("./data-access/index.cjs").createStore(provider); window.PawprintSetupPrefs=provider.setup;',
  ...files.map(f => fs.readFileSync(f+".jsx","utf8")),
  'createRoot(document.getElementById("root")).render(React.createElement(window.PetApp));'
].join("\n;\n");
require('esbuild').buildSync({
  stdin:{contents:source, loader:'jsx',resolveDir:process.cwd()}, bundle:true,
  external:['./vet-pdf.js'], minify:true, outfile:'bundle.js', define:{'process.env.NODE_ENV':'"production"'}
});
require('esbuild').buildSync({
  entryPoints:['vet-pdf.mjs'],bundle:true,target:'es2020',format:'esm',minify:true,
  loader:{'.woff':'binary'},outfile:'vet-pdf.js'
});
const notices=['react','react-dom','scheduler','pdf-lib','@pdf-lib/standard-fonts',
  '@pdf-lib/upng','pako','tslib','@fontsource/noto-sans'].map(name=>{
    const path='node_modules/'+name+'/';
    return name+'\n'+fs.readFileSync(path+fs.readdirSync(path).find(n=>/^LICENSE(\.|$)/i.test(n)),'utf8');
  });
notices.push('@pdf-lib/fontkit · Andrew Dillon, based on fontkit by Devon Govett\n'+fs.readFileSync('node_modules/pdf-lib/LICENSE.md','utf8').split('Permission is hereby')[1].replace(/^/,'Permission is hereby'));
fs.writeFileSync('NOTICE.txt',notices.join('\n').replace(/\r\n/g,'\n').replace(/[ \t]+$/gm,'').trimEnd()+'\n');
