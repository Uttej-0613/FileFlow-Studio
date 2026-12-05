"""Optional local desktop interface for PDF and OCR tools. No network server."""
import queue
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
from pathlib import Path
try:
    from .fileflow import pdf_operation, split_pdf, extract_text, ocr
except ImportError:
    from fileflow import pdf_operation, split_pdf, extract_text, ocr

TOOLS = {
    'merge': ('Merge PDFs', 'Add PDFs and arrange them in the desired order.', '.pdf'),
    'select': ('Extract / reorder', 'Enter page numbers or ranges in the desired order, e.g. 3,1-2.', '.pdf'),
    'split': ('Split PDF', 'Save each page as a separate PDF inside a ZIP.', '.zip'),
    'rotate': ('Rotate PDF', 'Rotate every page clockwise.', '.pdf'),
    'compress': ('Compress PDF', 'Compress page content streams; size reduction is not guaranteed.', '.pdf'),
    'extract-text': ('PDF to text', 'Extract embedded text. Scanned pages may contain no text.', '.txt'),
    'ocr': ('Image OCR', 'Extract text from a raster image using installed Tesseract.', '.txt'),
}


def execute(tool, paths, output, option=''):
    if tool not in TOOLS: raise ValueError('Unknown tool.')
    if not paths or (tool != 'merge' and len(paths) != 1):
        raise ValueError('Select the required input file(s).')
    if tool == 'split': return split_pdf(paths[0], output)
    if tool == 'extract-text': return extract_text(paths[0], output)
    if tool == 'ocr': return ocr(paths[0], output, option or 'eng')
    return pdf_operation(tool, paths, output, pages=option if tool == 'select' else None,
                         degrees=int(option) if tool == 'rotate' else 90)


class ToolPage(ttk.Frame):
    def __init__(self, parent, tool):
        super().__init__(parent, padding=20); self.tool=tool; self.paths=[]; self.busy=False; self.events=queue.Queue()
        title, description, self.ext=TOOLS[tool]
        ttk.Label(self,text=title,font=('TkDefaultFont',18,'bold')).pack(anchor='w')
        ttk.Label(self,text=description,wraplength=620).pack(anchor='w',pady=(5,18))
        ttk.Label(self,text='1. Select files').pack(anchor='w')
        self.listbox=tk.Listbox(self,height=6,selectmode='browse',exportselection=False)
        self.listbox.pack(fill='both',expand=True,pady=5)
        bar=ttk.Frame(self);bar.pack(fill='x',pady=5)
        self.controls=[]
        for label,fn in [('Choose files',self.choose),('Remove',self.remove),('Move up',lambda:self.move(-1)),('Move down',lambda:self.move(1))]:
            b=ttk.Button(bar,text=label,command=fn);b.pack(side='left',padx=(0,5));self.controls.append(b)
        self.option=tk.StringVar(value={'select':'1','rotate':'90','ocr':'eng'}.get(tool,''))
        if tool in {'select','rotate','ocr'}:
            ttk.Label(self,text={'select':'2. Pages (1-based)','rotate':'2. Degrees clockwise','ocr':'2. OCR language code'}[tool]).pack(anchor='w',pady=(10,3))
            if tool=='rotate': field=ttk.Combobox(self,textvariable=self.option,values=('90','180','270'),state='readonly')
            else: field=ttk.Entry(self,textvariable=self.option)
            field.pack(fill='x');self.controls.append(field)
        self.run_button=ttk.Button(self,text='Save result…',command=self.run);self.run_button.pack(anchor='w',pady=14)
        self.status=tk.StringVar(value='Ready. Originals will not be overwritten.')
        ttk.Label(self,textvariable=self.status,wraplength=620).pack(anchor='w')
    def refresh(self, selection=None):
        self.listbox.delete(0,'end')
        for path in self.paths:self.listbox.insert('end',str(path))
        if selection is not None and self.paths:self.listbox.selection_set(selection)
    def choose(self):
        if self.busy:return
        types=[('Images','*.png *.jpg *.jpeg *.webp *.tif *.tiff')] if self.tool=='ocr' else [('PDF documents','*.pdf')]
        if self.tool=='merge':
            paths=filedialog.askopenfilenames(parent=self,filetypes=types)
            if paths:self.paths.extend(Path(p) for p in paths)
        else:
            path=filedialog.askopenfilename(parent=self,filetypes=types)
            if path:self.paths=[Path(path)]
        self.refresh()
    def remove(self):
        if self.busy:return
        selection=self.listbox.curselection()
        if selection:self.paths.pop(selection[0]);self.refresh()
    def move(self, delta):
        if self.busy:return
        selection=self.listbox.curselection()
        if not selection:return
        i=selection[0];j=i+delta
        if 0<=j<len(self.paths):self.paths[i],self.paths[j]=self.paths[j],self.paths[i];self.refresh(j)
    def run(self):
        if self.busy:return
        if getattr(self.winfo_toplevel(),'processing',False):self.status.set('Wait for the other operation to finish.');return
        if not self.paths: self.status.set('Choose input files first.');return
        output=filedialog.asksaveasfilename(parent=self,defaultextension=self.ext,initialfile='fileflow-result'+self.ext,filetypes=[('Output','*'+self.ext)])
        if not output:return
        if Path(output).exists():self.status.set('Choose a new output filename; existing files are protected.');return
        paths=list(self.paths);option=self.option.get();self.busy=True;self.winfo_toplevel().processing=True;self.run_button.state(['disabled']);self.status.set('Processing locally…')
        def work():
            try:execute(self.tool,paths,output,option);self.events.put((True,f'Saved: {output}'))
            except Exception as exc:self.events.put((False,f'Error: {exc}'))
        threading.Thread(target=work,daemon=True).start();self.after(50,self.poll)
    def poll(self):
        try:ok,message=self.events.get_nowait()
        except queue.Empty:self.after(50,self.poll);return
        self.busy=False;self.winfo_toplevel().processing=False;self.run_button.state(['!disabled']);self.status.set(message)


def create_app():
    root=tk.Tk();root.title('FileFlow Studio — Local PDF & OCR');root.geometry('840x570');root.minsize(680,450)
    ttk.Label(root,text='FileFlow Studio  /  Local companion',font=('TkDefaultFont',15,'bold'),padding=12).pack(anchor='w')
    ttk.Label(root,text='Files stay on your device. Choose a tool below.',padding=(12,0,12,8)).pack(anchor='w')
    notebook=ttk.Notebook(root);notebook.pack(fill='both',expand=True,padx=12,pady=(0,12));pages={}
    for key,(title,_,_) in TOOLS.items():
        page=ToolPage(notebook,key);notebook.add(page,text=title);pages[key]=page
    def close():
        if any(page.busy for page in pages.values()):messagebox.showinfo('Processing','Wait for the current operation to finish.',parent=root)
        else:root.destroy()
    root.protocol('WM_DELETE_WINDOW',close)
    return root,pages

if __name__=='__main__':
    root,_=create_app();root.mainloop()
