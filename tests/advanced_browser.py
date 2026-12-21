"""Real browser coverage of every new tool, independent output readers, offline and privacy."""
import argparse,base64,io,json,subprocess,time,zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from pypdf import PdfReader,PdfWriter
from PIL import Image
from openpyxl import Workbook,load_workbook
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--chromium')
parser.add_argument('--browser',choices=['chromium','firefox','webkit'],default='chromium')
parser.add_argument('--base-url')
args=parser.parse_args()
base=(args.base_url or 'http://127.0.0.1:4175').rstrip('/')
server=None
if not args.base_url:
    import os
    server=subprocess.Popen(['node','serve.mjs'],cwd=ROOT,env={**os.environ,'PORT':'4175'})
    time.sleep(.5)

try:
    with sync_playwright() as p:
        opts={'args':['--no-sandbox','--disable-dev-shm-usage']} if args.browser=='chromium' else {}
        if args.chromium:opts['executable_path']=args.chromium
        browser=getattr(p,args.browser).launch(**opts)
        ctx=browser.new_context(accept_downloads=True,viewport={'width':1440,'height':900},service_workers='block')
        page=ctx.new_page();errors=[];external=[];passed=0
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        page.on('request',lambda r:external.append((r.method,r.url)) if not r.url.startswith((base+'/','blob:'+base+'/','data:')) or r.method!='GET' else None)
        def open_tool(id):
            page.goto(base+'/tools/'+id+'.html')
            page.locator('#run').wait_for()
        def download(btn):
            # Wait for the actual file transfer instead of Playwright's inferred
            # navigation. Firefox can report a pending blob navigation after
            # a successful download click, even though no page change occurs.
            with page.expect_download() as d:btn.click(no_wait_after=True)
            return Path(d.value.path()).read_bytes()
        def completed():
            expect(page.locator('#status')).to_contain_text('Complete.',timeout=20000)
        def file_input(name,data,mime):
            return {'name':name,'buffer':data,'mimeType':mime}
        def pass_(s):
            global passed
            passed+=1;print('PASS',s,flush=True)

        text_cases={
          'filter-csv':('name,city,score','Asha'),
          'sort-csv':('name,city,score','Ravi'),
          'remove-columns':('city,score','Hyderabad'),
          'validate-csv':('"valid": true','"duplicateRows": 1'),
          'detect-duplicates':('"duplicateRows": 1','"duplicateRecordNumbers"'),
          'xml-to-json':('"name": "people"','"name": "person"'),
          'json-to-xml':('<json>','<entry key="name">'),
          'json-tree':('"name": "Asha"','"score": 85'),
          'markdown':('# Private workspace','**Bold text**'),
          'diff-text':('+ Files stay local.','-   Keep'),
          'replace-text':('your documents private.','Process locally.'),
          'trim-spaces':('Keep your files private.','Process locally.'),
          'remove-blank':('FileFlow Studio\n  Keep','Process locally.'),
          'text-to-csv':('text','FileFlow Studio'),
          'base64-encode':('RmlsZUZsb3cgU3R1ZGlv',''),
          'base64-decode':('Hello World',''),
          'url-encode':('FileFlow%20Studio','%0A'),
          'url-decode':('hello world','')
        }
        for id,expected in text_cases.items():
            open_tool(id);page.locator('#sample').click()
            if id!='markdown':page.locator('#run').click()
            completed()
            data=download(page.locator('#save')).decode()
            assert all(s in data for s in expected),(id,data,expected)
            if id in ('filter-csv','sort-csv','remove-columns','validate-csv','detect-duplicates','text-to-csv'):assert page.locator('.table-preview table').is_visible()
            if id=='json-tree':assert page.locator('#preview details').count()>=2
            if id=='markdown':assert page.locator('#preview h1').inner_text()=='Private workspace'
            if id=='diff-text':assert page.locator('.diff-add').count() and page.locator('.diff-remove').count()
            pass_(id+' valid output')
        for id in ('csv-to-xlsx','json-to-xlsx'):
            open_tool(id);page.locator('#sample').click();page.locator('#run').click();completed()
            workbook=load_workbook(io.BytesIO(download(page.locator('#save'))))
            rows=list(workbook.active.values)
            assert rows[0][0]=='name' and rows[1][0]=='Asha',rows
            assert page.locator('.table-preview table').is_visible()
            pass_(id+' independent workbook reader')
        wb=Workbook();wb.active.append(['Name','Number','Formula']);wb.active.append(['Asha',12,'=SUM(B2:B2)']);f=io.BytesIO();wb.save(f)
        payload=f.getvalue()
        for id in ('xlsx-to-csv','xlsx-to-json'):
            open_tool(id);page.locator('#file').set_input_files(file_input('sample.xlsx',payload,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));page.locator('#run').click()
            expect(page.locator('#status')).to_contain_text('1 completed · 0 failed',timeout=20000)
            data=download(page.locator('#results button').first).decode();assert 'Asha' in data and '12' in data and '=SUM' not in data
            assert page.locator('.table-preview').is_visible()
            pass_(id+' external XLSX, formula not executed')
        open_tool('text-to-pdf');page.locator('#input').fill('FileFlow test document.\nSecond line.');page.locator('#run').click();completed()
        pdf=download(page.locator('#save'));assert 'FileFlow test document.' in PdfReader(io.BytesIO(pdf)).pages[0].extract_text();pass_('text-to-pdf real PDF text')
        writer=PdfWriter();writer.append(io.BytesIO(pdf));writer.add_blank_page(width=300,height=500);f=io.BytesIO();writer.write(f);two=f.getvalue()
        for id in ('merge-pdf','split-pdf','compress-pdf','rotate-pdf','reorder-pdf','extract-pdf','remove-pdf','pdf-text','preview-pdf'):
            open_tool(id)
            items=[file_input('fixture.pdf',two,'application/pdf')]
            if id=='merge-pdf':items.append(file_input('other.pdf',pdf,'application/pdf'))
            page.locator('#file').set_input_files(items)
            if id in ('reorder-pdf','extract-pdf','remove-pdf'):page.locator('#pages').fill('2,1' if id=='reorder-pdf' else '2')
            if id=='compress-pdf':page.locator('#confirm').check()
            if id=='preview-pdf':page.locator('#page').fill('2')
            page.locator('#run').click()
            expect(page.locator('#status')).to_contain_text('0 failed',timeout=30000)
            if id=='split-pdf':
                assert page.locator('#results button').count()==2
                data=download(page.locator('#zip'));z=zipfile.ZipFile(io.BytesIO(data));assert z.testzip() is None and len(z.namelist())==2
                assert all(len(PdfReader(io.BytesIO(z.read(n))).pages)==1 for n in z.namelist())
            elif id=='pdf-text':
                data=download(page.locator('#results button').first).decode()
                assert 'FileFlow test document.' in data and 'OCR required' in data,data
            elif id=='preview-pdf':
                data=download(page.locator('#results button').first);assert Image.open(io.BytesIO(data)).size==(600,1000)
                assert page.locator('.pdf-preview img').is_visible()
            else:
                r=PdfReader(io.BytesIO(download(page.locator('#results button').first)))
                assert len(r.pages)==({'merge-pdf':3,'extract-pdf':1,'remove-pdf':1}.get(id,2))
                if id=='rotate-pdf':assert r.pages[0].rotation==90
                if id=='reorder-pdf':assert float(r.pages[0].mediabox.width)==300
                if id=='remove-pdf':assert 'FileFlow test' in r.pages[0].extract_text()
                if id=='compress-pdf':assert not r.pages[0].extract_text()
            pass_(id+' real output')
        # Mixed valid / invalid, retry preserves successful results.
        open_tool('rotate-pdf');page.locator('#file').set_input_files([file_input('good.pdf',pdf,'application/pdf'),file_input('bad.pdf',b'bad','application/pdf')]);page.locator('#run').click()
        expect(page.locator('#status')).to_contain_text('1 completed · 1 failed')
        assert page.locator('#results button').count()==1
        page.locator('#retry').click();expect(page.locator('#status')).to_contain_text('0 completed · 1 failed');assert page.locator('#results button').count()==1
        pass_('failed PDF isolated and retry preserves success')
        open_tool('xml-to-json');page.locator('#input').fill('<!DOCTYPE x [<!ENTITY test SYSTEM "https://invalid.example/">]><x>&test;</x>');page.locator('#run').click();expect(page.locator('#status')).to_contain_text('DTD');assert page.locator('#save').is_disabled();pass_('DTD blocked')
        open_tool('markdown');page.locator('#input').fill('**Safe** <img src="https://invalid.example/x" onerror="alert(1)"> <script>alert(1)</script>');page.locator('#run').click();completed();assert page.locator('#preview img,#preview script').count()==0;pass_('unsafe Markdown stripped')
        open_tool('workflow');page.locator('#sample').click();page.locator('#stepType').select_option('encode');page.locator('#addStep').click();page.locator('#saveLocal').click();expect(page.locator('#status')).to_contain_text('saved');page.reload();page.locator('#loadLocal').click();expect(page.locator('#status')).to_contain_text('loaded');assert page.locator('.flow-step').count()==2
        page.locator('#sample').click();page.locator('#previewFlow').click();expect(page.locator('#status')).to_contain_text('Step previews ready',timeout=20000);assert page.locator('#workflowPreview figure').count()==3;page.locator('#run').click();expect(page.locator('#status')).to_contain_text('0 failed');pass_('local workflow persistence and intermediate previews')
        # Isolate image download coverage from the many preceding downloads.
        # Preserve saved preferences/recipes; use a fresh browser context so
        # desktop download prompts or browser download throttles cannot carry
        # over from a long sequence of unrelated conversions.
        saved_state=ctx.storage_state();ctx.close()
        ctx=browser.new_context(accept_downloads=True,viewport={'width':1440,'height':900},service_workers='block',storage_state=saved_state)
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        page.on('request',lambda r:external.append((r.method,r.url)) if not r.url.startswith((base+'/','blob:'+base+'/','data:')) or r.method!='GET' else None)
        open_tool('resize-image');page.locator('#sample').click();page.locator('#width').fill('100');page.locator('#height').fill('100');page.locator('#lockRatio').uncheck();page.locator('#run').click();expect(page.locator('#status')).to_contain_text('0 failed');assert Image.open(io.BytesIO(download(page.locator('#results button').first))).size==(100,100);assert page.locator('#results img').count()==2;pass_('unlocked image resize and before/after')
        open_tool('crop-image');page.locator('#sample').click();img=page.locator('#cropVisual img');img.wait_for();expect(img).to_be_visible();img.scroll_into_view_if_needed();page.wait_for_timeout(150);box=img.bounding_box();page.mouse.move(box['x']+box['width']*.1,box['y']+box['height']*.1);page.mouse.down();page.mouse.move(box['x']+box['width']*.6,box['y']+box['height']*.6);page.mouse.up();page.wait_for_timeout(150);page.locator('#run').scroll_into_view_if_needed();page.locator('#run').click();expect(page.locator('#status')).to_contain_text('0 failed',timeout=20000);size=Image.open(io.BytesIO(download(page.locator('#results button').first))).size;assert abs(size[0]-320)<=3 and abs(size[1]-200)<=3,size;pass_('visual crop maps to original pixels')
        page.goto(base+'/tools/workflow.html?preset=gray');page.locator('#run').wait_for();assert page.locator('.flow-step').count()==2;assert page.locator('#format').input_value()=='image/png';pass_('featured workflow preset')
        open_tool('convert-image');buffer=io.BytesIO();Image.new('RGBA',(32,32),(0,0,0,0)).save(buffer,format='PNG');data=buffer.getvalue();page.locator('#file').set_input_files([file_input('valid.png',data,'image/png'),file_input('wrong.jpg',data,'image/jpeg')]);page.locator('#run').click();expect(page.locator('#status')).to_contain_text('1 failed');assert page.locator('#results button').count()==1;page.locator('#retry').click();expect(page.locator('#status')).to_contain_text('1 failed');assert page.locator('#results button').count()==1;pass_('image MIME mismatch blocked and retry retains success')
        page.goto(base+'/index.html');assert page.locator('#recent-section').is_visible();page.locator('#clear-recent').click();assert not page.locator('#recent-section').is_visible();pass_('recent history and clear')
        for width in (375,768,1440):
            page.set_viewport_size({'width':width,'height':900});page.goto(base+'/index.html');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
            for id in ('workflow','preview-pdf','xlsx-to-json','markdown'):
                open_tool(id);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,id)
        pass_('mobile tablet and desktop widths')
        assert not external,external
        assert not errors,errors
        ctx.close()
        # Test offline with actual SW caching and a complex library-dependent task.
        ctx=browser.new_context(accept_downloads=True,service_workers='allow');page=ctx.new_page()
        page.goto(base+'/index.html');deadline=time.monotonic()+60
        while not page.evaluate('navigator.serviceWorker.controller!==null') and time.monotonic()<deadline:page.wait_for_timeout(250)
        assert page.evaluate('navigator.serviceWorker.controller!==null'),'Service worker failed to activate'
        ctx.set_offline(True);open_tool('pdf-text');page.locator('#file').set_input_files(file_input('sample.pdf',pdf,'application/pdf'));page.locator('#run').click();expect(page.locator('#status')).to_contain_text('0 failed',timeout=30000);assert 'FileFlow test' in download(page.locator('#results button').first).decode()
        open_tool('csv-to-xlsx');page.locator('#sample').click();page.locator('#run').click();completed();assert load_workbook(io.BytesIO(download(page.locator('#save')))).active['A2'].value=='Asha';pass_('offline PDF and Excel after cache activation')
        browser.close();print(f'{passed} advanced browser checks passed.',flush=True)
finally:
    if server:server.terminate();server.wait(timeout=5)
