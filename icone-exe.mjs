import * as R from 'resedit'; import fs from 'fs';
const f=process.argv[2]; const exe=R.NtExecutable.from(fs.readFileSync(f),{ignoreCert:true}); const res=R.NtExecutableResource.from(exe);
const ico=R.Data.IconFile.from(fs.readFileSync('icone.ico'));
const g=R.Resource.IconGroupEntry.fromEntries(res.entries)[0]; R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,g.id,g.lang,ico.icons.map(i=>i.data));
const v=R.Resource.VersionInfo.fromEntries(res.entries)[0]; v.setFileVersion(3,0,0,0); v.setProductVersion(3,0,0,0);
for(const l of v.getAllLanguagesForStringValues()) v.setStringValues(l,{ProductName:'Tela Canja',FileDescription:'Tela Canja',InternalName:'Tela Canja',OriginalFilename:'Tela Canja.exe',CompanyName:'Tela Canja'});
v.outputToResourceEntries(res.entries); res.outputResource(exe); fs.writeFileSync(f,Buffer.from(exe.generate()));
