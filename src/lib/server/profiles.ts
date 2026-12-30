import {requireValue} from './records.ts'
import type {Fields} from '../content.ts'
import {isPhoto} from '../library.ts'
export function verifyResource(d:Fields,assets:Fields[]){
 const need=(role:string,...types:string[])=>{
  const ref=d.files?.[role]
  const file=assets.find(a=>a.id===ref?.fileId&&a.media_id===ref?.mediaId)
  requireValue(file && (types.length?types.includes(file.mime):isPhoto(file.mime)),role+' · Datei fehlt oder Format falsch')
  return file
 }
 if(d.profile==='timeline'){
  requireValue(d.resourceId && !Object.keys(d.files).length,'Publikation fehlt')
 }else if(d.profile==='document'){
  const source=assets.find(a=>a.id===d.sourceId&&a.mime==='application/pdf')
  requireValue(source&&d.pages.length&&d.pages.length<=24,'PDF-Quelle fehlt')
  for(const n of d.pages){
   const image=need('page-'+n,'image/png')
   requireValue(image.source_file===source.id&&n<=source.spec.pages&&image.recipe.page===n,'Ungültige Seite '+n)
  }
  if(d.files.download)requireValue(need('download','application/pdf').id===source.id,'PDF-Version prüfen')
  requireValue(Object.keys(d.files).length===d.pages.length+Number(!!d.files.download),'Seiten prüfen')
 }else if(d.profile==='video'||d.profile==='external'){
  need('poster')
  if(d.profile==='video')need('video','video/webm','video/mp4')
  else {
   const url=URL.parse(d.url)
   requireValue(url&&url.protocol==='https:'&&!url.username&&!url.password,'Öffentliche HTTPS-URL wählen')
  }
  requireValue(Object.keys(d.files).length===(d.profile==='video'?2:1),'Dateiauswahl prüfen')
 }else requireValue(false,'Unbekanntes Profil')
}
