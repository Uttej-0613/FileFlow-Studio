"""DOM integration tests using Chromium. --injected runs in restricted environments.
Normal mode uses the real HTTP site and checks navigation; injected mode tests the
same HTML/CSS/JS with set_content, without HTTP, CSP or service-worker coverage.
"""
import argparse, base64, io, json, re, subprocess, tempfile, time, zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright,expect
from pypdf import PdfReader
ROOT=Path(__file__).resolve().parents[1]; SITE=ROOT/'site'
IMAGE_IDS=['compress-image','resize-image','convert-image','crop-image','rotate-image','clean-image','images-to-pdf','workflow']
TEXT_IDS=['csv-to-json','json-to-csv','deduplicate-csv','clean-csv','format-json','count-words','change-case','extract-summary']

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--injected',action='store_true');ap.add_argument('--chromium');ap.add_argument('--browser',choices=['chromium','firefox','webkit'],default='chromium');ap.add_argument('--preview-dir',type=Path);args=ap.parse_args()
    if args.injected:ap.error('Injected mode cannot validate the worker-based application; use the HTTP test mode.')
    server=None; passed=0; errors=[]
    if not args.injected:
        server=subprocess.Popen(['node','serve.mjs'],cwd=ROOT);time.sleep(1)
    try:
        with sync_playwright() as p:
            launch={'args':['--no-sandbox','--disable-dev-shm-usage']} if args.browser=='chromium' else {};
            if args.chromium:launch['executable_path']=args.chromium
            browser=getattr(p,args.browser).launch(**launch);ctx=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True,service_workers='block');page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
            def load(path):
                if args.injected:
                    # Isolate each page in a new JS realm, avoiding globals from the previous tool.
                    nonlocal page
                    page.close();page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
                    html=(SITE/path).read_text();html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>','',html);html=re.sub(r'<script[^>]*>.*?</script>','',html);html=re.sub(r'<link[^>]*>','',html);html=html.replace('</head>','<style>'+(SITE/'style.css').read_text()+'</style></head>');page.set_content(html)
                    names=['catalog.js','core.js','image.js','data.js','pdf.js','tool.js'] if path.startswith('tools/') else ['home.js'];source='\n'.join(re.sub(r'^import .*?;\s*','', (SITE/n).read_text(),flags=re.M).replace('export ','') for n in names);page.add_script_tag(content='(()=>{\n'+source+'\n})();');page.add_script_tag(content=(SITE/'theme.js').read_text())
                else:page.goto('http://127.0.0.1:4174/'+path)
                page.evaluate("""()=>{window.__downloads=[];const original=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{window.__downloads.push(b);return original(b)};document.addEventListener('click',e=>{if(e.target.closest('a[download]'))e.preventDefault()})}""")
            def check(name,fn):
                nonlocal passed
                fn();passed+=1;print('PASS',name,flush=True)
            def download_bytes(button):
                button.click();page.wait_for_timeout(100);s=page.evaluate("async()=>{const b=window.__downloads.at(-1);const a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.slice(i,i+8192));return btoa(s)}");return base64.b64decode(s)
            def home():
                load('index.html');assert page.locator('.tile').count()==48;page.locator('#search').fill('compress');assert page.locator('.tile:visible').count()>=1;page.locator('#search').fill('not-a-tool');assert page.locator('#no-results').is_visible();page.locator('#search').fill('');assert page.locator('.tile:visible').count()==48
                if args.preview_dir:page.screenshot(path=str(args.preview_dir/'fileflow-home-preview.png'),full_page=True)
                if not args.injected:page.locator('.tile').first.click();assert page.locator('h1').inner_text()=='Compress image'
            check('directory search and 48 tool links',home)
            for id in IMAGE_IDS:
                def image_case(id=id):
                    load('tools/'+id+'.html');page.locator('#sample').click();page.locator('#run:enabled').wait_for();
                    if id=='resize-image':page.locator('#width').fill('320');page.locator('#height').fill('200')
                    if id=='convert-image':page.locator('#format').select_option('image/jpeg')
                    if id=='workflow':page.locator('#stepType').select_option('grayscale');page.locator('#addStep').click()
                    page.locator('#run').click();page.locator('#status').filter(has_text='completed').wait_for(timeout=15000);assert '0 failed' in page.locator('#status').inner_text();data=download_bytes(page.locator('#results button').first)
                    if id=='images-to-pdf':assert len(PdfReader(io.BytesIO(data)).pages)==1
                    else:
                        im=Image.open(io.BytesIO(data));im.load();assert im.size==({'resize-image':(320,200),'crop-image':(200,200),'rotate-image':(400,640)}.get(id,(640,400)));assert im.format==({'convert-image':'JPEG','clean-image':'PNG'}.get(id,'WEBP'))
                    if args.preview_dir and id=='compress-image':page.screenshot(path=str(args.preview_dir/'fileflow-tool-preview.png'),full_page=True)
                check(id+' valid input and downloaded output',image_case)
            for id in TEXT_IDS:
                def text_case(id=id):
                    load('tools/'+id+'.html');page.locator('#sample').click();page.locator('#run').click();assert not page.locator('#save').is_disabled();output=page.locator('#output').input_value();assert output
                    if id=='csv-to-json':assert len(json.loads(output))==3
                    if id=='json-to-csv':assert output=='name,score\r\nAsha,90\r\nRavi,85' or output=='name,score\nAsha,90\nRavi,85'
                    if id=='deduplicate-csv':assert 'Removed 1' in page.locator('#status').inner_text()
                    if id=='format-json':assert len(json.loads(output))==2
                    if id=='count-words':assert 'words:' in output and page.locator('#stats').is_visible()
                    if id=='change-case':assert output==output.upper()
                    assert download_bytes(page.locator('#save')).decode().replace('\r\n','\n')==output.replace('\r\n','\n')
                check(id+' valid input and downloaded output',text_case)
            def bad_image():
                load('tools/convert-image.html');page.locator('#file').set_input_files({'name':'bad.png','mimeType':'image/png','buffer':b'not an image'});page.locator('#run').click();page.locator('#status').filter(has_text='1 failed').wait_for();assert page.locator('#results button').count()==0
            check('corrupt image rejected',bad_image)
            def bad_crop():
                load('tools/crop-image.html');page.locator('#sample').click();page.locator('#run:enabled').wait_for();page.locator('#width').fill('1000');page.locator('#run').click();page.locator('#status').filter(has_text='1 failed').wait_for();assert 'outside' in page.locator('#results').inner_text()
            check('out-of-bounds crop rejected',bad_crop)
            def bad_json():
                load('tools/format-json.html');page.locator('#input').fill('{bad');page.locator('#run').click();assert page.locator('#status').evaluate("e=>e.classList.contains('error')");assert page.locator('#save').is_disabled()
            check('invalid JSON rejected',bad_json)
            def zip_batch():
                load('tools/convert-image.html');buf=io.BytesIO();Image.new('RGBA',(40,20),(255,0,0,128)).save(buf,format='PNG');payload=buf.getvalue();page.locator('#file').set_input_files([{'name':n,'mimeType':'image/png','buffer':payload} for n in ['a.png','A.png']]);page.locator('#run').click();page.locator('#status').filter(has_text='2 completed').wait_for();page.locator('#zip').click();page.locator('#status').filter(has_text='ZIP ready').wait_for();data=page.evaluate("async()=>Array.from(new Uint8Array(await window.__downloads.at(-1).arrayBuffer()))");z=zipfile.ZipFile(io.BytesIO(bytes(data)));assert len(z.namelist())==2 and len(set(n.lower() for n in z.namelist()))==2 and z.testzip() is None
            check('ZIP output with duplicate filenames',zip_batch)
            def workflow_roundtrip():
                load('tools/workflow.html');page.locator('#stepType').select_option('rotate');page.locator('#addStep').click();data=download_bytes(page.locator('#saveFlow'));w=json.loads(data);assert [s['type'] for s in w['steps']]==['resize','rotate'];page.locator('#flowFile').set_input_files({'name':'flow.json','mimeType':'application/json','buffer':data});page.locator('#status').filter(has_text='Workflow loaded').wait_for();assert page.locator('.flow-step').count()==2;page.locator('#flowFile').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{"version":99}'});page.locator('#status.error').wait_for();assert page.locator('.flow-step').count()==2
            check('workflow export/import and invalid version',workflow_roundtrip)
            def pdf_order():
                load('tools/images-to-pdf.html');inputs=[]
                for name,size in [('portrait.png',(20,40)),('landscape.png',(40,20))]:
                    buf=io.BytesIO();Image.new('RGB',size,'red').save(buf,format='PNG');inputs.append({'name':name,'mimeType':'image/png','buffer':buf.getvalue()})
                page.locator('#file').set_input_files(inputs);page.get_by_role('button',name='Move up landscape.png').click();page.locator('#run').click();page.locator('#status').filter(has_text='2 completed').wait_for();pdf=PdfReader(io.BytesIO(download_bytes(page.locator('#results button').first)));assert len(pdf.pages)==2;assert pdf.pages[0].mediabox.width>pdf.pages[0].mediabox.height;assert pdf.pages[1].mediabox.width<pdf.pages[1].mediabox.height
            check('multi-page PDF ordering and page orientation',pdf_order)
            def transparency():
                load('tools/convert-image.html');buf=io.BytesIO();Image.new('RGBA',(20,20),(0,0,0,0)).save(buf,format='PNG');page.locator('#file').set_input_files({'name':'transparent.png','mimeType':'image/png','buffer':buf.getvalue()});page.locator('#format').select_option('image/jpeg');page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for();im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));assert min(im.getpixel((10,10)))>245
            check('JPEG transparency flattened to white',transparency)
            def metadata():
                load('tools/clean-image.html');buf=io.BytesIO();im=Image.new('RGB',(30,20),'blue');exif=Image.Exif();exif[270]='private fixture';im.save(buf,format='JPEG',exif=exif);page.locator('#file').set_input_files({'name':'metadata.jpg','mimeType':'image/jpeg','buffer':buf.getvalue()});page.locator('#format').select_option('image/jpeg');page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for();im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));assert im.getexif().get(270) is None
            check('original JPEG EXIF not copied',metadata)
            def bad_csv():
                load('tools/csv-to-json.html');page.locator('#input').fill('a,b\n1');page.locator('#run').click();assert page.locator('#status').evaluate("e=>e.classList.contains('error')");assert page.locator('#save').is_disabled()
            check('CSV column mismatch rejected',bad_csv)

            def theme():
                load('index.html');page.locator('#theme').select_option('dark');expect(page.locator('html')).to_have_attribute('data-theme','dark');expect(page.locator('html')).to_have_css('background-color','rgb(25, 27, 25)')
                if args.preview_dir:page.screenshot(path=str(args.preview_dir/'fileflow-rc2-dark.png'),full_page=True)
                if not args.injected:
                    page.locator('.tile').first.click();assert page.locator('html').get_attribute('data-theme')=='dark'
                page.locator('#theme').select_option('light');expect(page.locator('html')).to_have_attribute('data-theme','light');expect(page.locator('html')).to_have_css('background-color','rgb(249, 249, 247)')
                page.emulate_media(color_scheme='dark');page.locator('#theme').select_option('system');expect(page.locator('html')).to_have_attribute('data-theme','dark')
                page.emulate_media(color_scheme='light')
                # Firefox's headless media emulation does not reliably dispatch a
                # change event on GitHub's runner. Verify the persisted system
                # preference against the new scheme on navigation; Chromium also
                # exercises the live matchMedia change event.
                if args.browser=='firefox':load('index.html')
                expect(page.locator('html')).to_have_attribute('data-theme','light')
                expect(page.locator('#theme')).to_have_value('system')
            check('light, dark and system themes',theme)
            def large_fixture():
                buf=io.BytesIO();im=Image.new('RGB',(8256,5504),(80,120,160));im.save(buf,format='JPEG',quality=90);return {'name':'DSC_fixture.JPG','mimeType':'image/jpeg','buffer':buf.getvalue()}
            fixture=large_fixture()
            def large_pdf():
                load('tools/images-to-pdf.html');page.locator('#file').set_input_files(fixture);page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for(timeout=30000);assert '0 failed' in page.locator('#status').inner_text();pdf=PdfReader(io.BytesIO(download_bytes(page.locator('#results button').first)));assert len(pdf.pages)==1;im=pdf.pages[0]['/Resources']['/XObject']['/Im0'].get_object();assert (im['/Width'],im['/Height'])==(3000,2000);assert 'resized' in page.locator('#results').inner_text()
            check('45.4 MP DSLR JPEG to valid PDF',large_pdf)
            def large_resize():
                load('tools/resize-image.html');page.locator('#file').set_input_files(fixture);page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for(timeout=30000);im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));im.load();assert im.size==(1920,1280)
            check('45.4 MP JPEG resize',large_resize)
            def large_convert():
                load('tools/convert-image.html');page.locator('#file').set_input_files(fixture);page.locator('#format').select_option('image/jpeg');page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for(timeout=30000);im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));im.load();assert im.width*im.height<=36_000_000;assert im.width>6000;assert 'automatically fitted' in page.locator('#results').inner_text()
            check('45.4 MP JPEG safe canvas conversion',large_convert)
            def large_crop():
                load('tools/crop-image.html');page.locator('#file').set_input_files(fixture);page.locator('#x').fill('8000');page.locator('#y').fill('5000');page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for(timeout=30000);im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));im.load();assert im.size==(200,200)
            check('large JPEG crop uses original coordinates',large_crop)
            def partial_pdf():
                load('tools/images-to-pdf.html');buf=io.BytesIO();Image.new('RGB',(60,40),'blue').save(buf,format='JPEG');page.locator('#file').set_input_files([{'name':'valid.jpg','mimeType':'image/jpeg','buffer':buf.getvalue()},{'name':'bad.jpg','mimeType':'image/jpeg','buffer':b'bad'}]);page.locator('#run').click();page.locator('#status').filter(has_text='Remove failed files').wait_for();assert page.locator('#results button').count()==0;page.locator('#partial').check();page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for();assert '1 failed' in page.locator('#status').inner_text();assert '1 omitted' in page.locator('#results').inner_text();assert len(PdfReader(io.BytesIO(download_bytes(page.locator('#results button').first))).pages)==1
            check('PDF partial export requires explicit opt-in',partial_pdf)
            def webp_input():
                load('tools/convert-image.html');buf=io.BytesIO();Image.new('RGB',(80,40),'red').save(buf,format='WEBP',lossless=True);page.locator('#file').set_input_files({'name':'photo.webp','mimeType':'image/webp','buffer':buf.getvalue()});page.locator('#format').select_option('image/png');page.locator('#run').click();page.locator('#status').filter(has_text='1 completed').wait_for();im=Image.open(io.BytesIO(download_bytes(page.locator('#results button').first)));assert im.size==(80,40) and im.format=='PNG'
            check('WebP input to PNG',webp_input)
            def mobile():
                load('tools/resize-image.html');page.set_viewport_size({'width':375,'height':812});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert page.locator('#choose').is_visible()
                if args.preview_dir:page.screenshot(path=str(args.preview_dir/'fileflow-mobile-preview.png'),full_page=True)
            check('mobile width and controls',mobile)
            assert not errors,errors;browser.close()
    finally:
        if server:server.terminate();server.wait(timeout=5)
    print(f'{passed} browser DOM checks passed ({"injected; no HTTP/CSP/service worker" if args.injected else "HTTP"}).')
if __name__=='__main__':main()
