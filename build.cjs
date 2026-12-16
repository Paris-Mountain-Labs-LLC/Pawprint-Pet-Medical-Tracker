const fs = require("node:fs");
const files = ["icons","helpers","charts","care","dashboard","pet1","pet2","globalscreens","modals","App"];
const source = [
  'const React=require("react"), {createRoot}=require("react-dom/client");',
  ...files.map(f => fs.readFileSync(f+".jsx","utf8")),
  'createRoot(document.getElementById("root")).render(React.createElement(window.PetApp));'
].join("\n;\n");
require('esbuild').buildSync({
  stdin:{contents:source, loader:'jsx',resolveDir:process.cwd()}, bundle:true,
  minify:true, outfile:'bundle.js', define:{'process.env.NODE_ENV':'"production"'}
});
fs.writeFileSync('NOTICE.txt',['react','react-dom','scheduler'].map(name=>name+'\n'+fs.readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n'));
