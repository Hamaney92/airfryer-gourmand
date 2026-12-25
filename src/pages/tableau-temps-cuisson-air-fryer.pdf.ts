import qrcode from 'qrcode-generator';
import { PDFDocument, PDFString, StandardFonts, rgb, PageSizes, type PDFPage } from 'pdf-lib';
import { cookingGroups, type CookingRow } from '../lib/cooking-table';
import { SITE } from '../lib/site';

export async function GET() {
  const groups = await cookingGroups();
  const total = Object.values(groups).flat().length;
  if (!total) throw new Error('Tableau de cuisson vide');
  const doc = await PDFDocument.create();
  doc.setTitle('Temps de cuisson air fryer | Airfryer Gourmand');
  doc.setAuthor(SITE.name);
  doc.setLanguage('fr-FR');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [width,height] = PageSizes.A4;
  const ink = rgb(.13,.13,.13), gold = rgb(1,.86,.12), gray = rgb(.94,.94,.93);
  const margin = 24, gap = 17, col = (width-2*margin-gap)/2;
  const step = 17, start = height-94, bottom = 65;
  const link = (page: PDFPage, x: number, y: number, w: number, h: number, uri: string) => {
    const annotation = doc.context.obj({
      Type:'Annot', Subtype:'Link', Rect:[x,y,x+w,y+h], Border:[0,0,0],
      A:{ Type:'Action', S:'URI', URI: PDFString.of(uri) }
    });

    page.node.addAnnot(doc.context.register(annotation));
  };
  type Block = { label: string; rows: CookingRow[] };
  // Keep related categories together. A long category continues under a repeated heading.
  const order = ['Volaille','Viandes','Charcuterie','Plats','Poissons','Œufs','Surgelés','Légumes','Accompagnements','Apéro','Desserts'];
  const columns: Block[][] = [];
  let free = 0;
  const capacity = Math.floor((start-bottom)/step);
  for (const label of new Set([...order,...Object.keys(groups)])) {
    const rows = [...(groups[label] || [])];
    let continued = false;
    while (rows.length) {
      if (free < 3 || (rows.length + 2 > free && rows.length + 2 <= capacity)) {
        columns.push([]);
        free = capacity;
      }
      const part = rows.splice(0, free-2);
      columns.at(-1)!.push({ label: label + (continued ? ' (suite)' : ''), rows: part });
      free -= part.length+2;
      continued = true;
    }
  }
  const qr = qrcode(0, 'M');
  qr.addData(SITE.url+'/tableau-temps-cuisson-air-fryer/');
  qr.make();
  const modules = qr.getModuleCount();
  const unit = 60/modules;
  const pages = Math.ceil(columns.length/2);
  for (let i=0; i<pages; i++) {
    const page = doc.addPage(PageSizes.A4);
    function text(value: string, x: number, y: number, size: number, font=regular, right=false, max=width) {
      const length = font.widthOfTextAtSize(value,size);
      if (length>max) size *= max/length;
      if (size<8) throw new Error('Libellé à raccourcir pour le PDF : '+value);
      page.drawText(value,{ x:right ? x-font.widthOfTextAtSize(value,size) : x, y, size, font, color:ink });
    }
    page.drawRectangle({x:margin,y:height-37,width:123,height:19,color:gold});
    text('AIRFRYER GOURMAND',margin+7,height-31,9.5,bold);
    text(total+' PRÉPARATIONS     /     '+(i+1)+' SUR '+pages,margin+138,height-31,9,bold);
    for (let r=0; r<modules; r++) {
      for (let c=0; c<modules; c++) {
        if (qr.isDark(r,c)) page.drawRectangle({
          x:width-margin-60+c*unit,y:height-18-(r+1)*unit,width:unit+.03,height:unit+.03,color:ink,
        });
      }
    }
    text('Temps de cuisson air fryer',margin,height-67,25,bold);
    text('Cliquez sur un aliment pour ouvrir sa fiche. Sur papier, scannez le code pour retrouver le tableau.',margin,height-82,10);
    columns.slice(i*2,i*2+2).forEach((column,index)=>{
      const x = margin+index*(col+gap);
      let y = start;
      for (const block of column) {
        y -= step+3;
        page.drawRectangle({x,y,width:col,height:step+3,color:gold});
        text(block.label,x+5,y+5,10,bold,false,col-122);
        for (const [label,offset] of [['Pers.',83],['Temp.',43],['Durée',5]] as const) {
          text(label,x+col-offset,y+5,8.5,bold,true);
        }
        block.rows.forEach((row,n)=>{
          y -= step;
          if (!(n%2)) page.drawRectangle({x,y,width:col,height:step,color:gray});
          text(row.nom,x+5,y+5,9.5,regular,false,col-116);
          text(String(row.servings || '—'),x+col-90,y+5,9,regular,true,20);
          text(row.temp,x+col-43,y+5,9,bold,true,37);
          text(row.cook+' min',x+col-5,y+5,9,bold,true,36);
          link(page,x,y,col,step,SITE.url+'/recettes/'+row.slug+'/');
        });
        y -= step-3;
      }
    });
    page.drawLine({start:{x:margin,y:55},end:{x:width-margin,y:55},thickness:1,color:ink});
    text('Repères indicatifs pour les portions indiquées. Vérifiez la cuisson et suivez la notice de votre appareil.',margin,39,9.5,bold);
    text('Pour les cuissons en plusieurs étapes, consultez la fiche. Le temps affiché exclut la préparation.',margin,24,9.5);
  }
  return new Response(await doc.save(), {headers:{'Content-Type':'application/pdf'}});
}
