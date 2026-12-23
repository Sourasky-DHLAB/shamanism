import json, os, time, subprocess, pathlib, re, traceback
from pywinauto import Desktop
from pywinauto.keyboard import send_keys
import win32clipboard, win32gui, win32con
root = pathlib.Path.cwd()
files = sorted((root/'evidence/corpus').glob('*.txt'))
assert len(files)==500
ui = Desktop(backend='uia')
stage = 'launch'
def report(msg):
    msg = re.sub(r'[^a-zA-Z0-9 .,:_/-]', ' ', str(msg))[:205]
    print(msg,flush=True)
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        print('result='+msg,file=out)
def paste(text):
    win32clipboard.OpenClipboard()
    try:
        win32clipboard.EmptyClipboard()
        win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT)
    finally:
        win32clipboard.CloseClipboard()
    send_keys('^v')
    time.sleep(.5)
    send_keys('{ENTER}')
def window():
    return ui.window(handle=win32gui.GetForegroundWindow()).wrapper_object()
def info():
    w = window()
    buttons = [x.window_text()[:40] for x in w.descendants() if x.element_info.control_type in ['Button','CheckBox','RadioButton']]
    labels = [x.window_text()[:25] for x in w.descendants() if x.element_info.control_type == 'Text' and x.window_text()]
    return w.window_text()+' '+w.class_name()+' '+','.join(buttons)+' '+','.join(labels)[:65]
try:
    exe = pathlib.Path(os.environ['ANTCONC'])
    proc = subprocess.Popen([str(exe)],cwd=exe.parent)
    for _ in range(45):
        time.sleep(1)
        wins = [w for w in ui.windows() if 'antconc' in w.window_text().lower()]
        if wins and wins[0].rectangle().width()>600: break
    if not wins: raise RuntimeError('no AntConc window')
    time.sleep(4)
    def focus_app():
        for _ in range(25):
            candidates = [w for w in ui.windows() if 'antconc' in w.window_text().lower() and w.rectangle().width()>600]
            if candidates:
                candidates[0].set_focus()
                time.sleep(1)
                title = window().window_text().lower()
                if 'license' in title or 'antconc' in title:
                    return
            time.sleep(1)
        raise RuntimeError('window focus timeout')
    focus_app()
    stage = 'window'
    report(stage)
    if 'license' in window().window_text().lower():
        stage = 'license'
        dialog = window()
        if 'antconc' not in ' '.join(x.window_text() for x in dialog.descendants()).lower():
            raise RuntimeError('unknown license')
        def label(x):
            return x.window_text().replace('&','').lower().strip()
        for x in dialog.descendants(control_type='CheckBox'):
            if label(x).startswith(('i agree','i accept','i have read')) and not x.get_toggle_state():
                x.click_input()
        accept = [x for x in dialog.descendants(control_type='Button') if label(x) in ('i agree','i accept','agree','accept','accept license','accept agreement','agree and continue')]
        if len(accept)!=1: raise RuntimeError('inspect license buttons')
        accept[0].click_input()
        time.sleep(5)
        focus_app()
    if 'antconc' not in window().window_text().lower(): raise RuntimeError('unexpected window')
    stage = 'open'
    send_keys('^n')
    time.sleep(2)
    if window().class_name() != '#32770': raise RuntimeError('no file dialog')
    # Avoid the native filename field's length limit for multiple absolute paths.
    send_keys('^l')
    paste(str(files[0].parent))
    time.sleep(2)
    items = [x for x in window().descendants(control_type='ListItem')
             if re.match(r'^\d{3}', x.window_text())]
    # UI Automation only exposes the visible part of a virtualized list.
    if not items: raise RuntimeError('No fixture files visible')
    items[0].click_input()
    send_keys('^a')
    time.sleep(1)
    if not all(item.is_selected() for item in items):
        raise RuntimeError('Incomplete visible selection')
    send_keys('{ENTER}')
    time.sleep(14)
    def file_warning():
        if 'The following user file' in info() and window().window_text() == 'Warning':
            details = [x.window_text() for x in window().descendants() if x.window_text()]
            (root/'evidence'/'import-warning.json').write_text(json.dumps(details), encoding='utf-8')
            next(x for x in window().descendants(control_type='Button') if x.window_text()=='OK').click_input()
            time.sleep(3)

    stage = 'target'
    file_warning()
    if 'Use as target corpus' in info():
        dialog = window()
        target = next(x for x in dialog.descendants() if x.window_text()=='Use as target corpus')
        target.click_input()
        time.sleep(.5)
        if 'Use as target corpus' in info():
            next(x for x in dialog.descendants(control_type='Button') if x.window_text()=='OK').click_input()
        time.sleep(12)
    file_warning()
    stage = 'search'
    report(stage)
    if 'antconc' not in window().window_text().lower(): raise RuntimeError('corpus dialog')

    labels = [x.window_text() for x in window().descendants(control_type='Text') if x.window_text()]
    (root/'evidence'/'target.json').write_text(json.dumps(labels), encoding='utf-8')
    def export(name):
        global stage
        stage = 'save '+name
        dest = root/'evidence'/name
        send_keys('^s')
        for _ in range(20):
            time.sleep(1)
            if win32gui.GetClassName(win32gui.GetForegroundWindow()) == '#32770':
                break
        else:
            stage += ' '+window().class_name()+' '+window().window_text()[:26]
            raise RuntimeError('save dialog')
        paste(str(dest))
        time.sleep(3)
        text = dest.read_text(encoding='utf-8-sig')
        report('Saved '+name)
        if 'results have been sav' in info().lower():
            send_keys('{ENTER}')
            time.sleep(1)
        return text

    send_keys('^1')
    time.sleep(1)
    def expand_page():
        global stage
        stage = 'pagination'
        w = window()
        labels = [x for x in w.descendants(control_type='Text') if x.is_visible()
                  and 'page size' in x.window_text().lower()]
        combos = [x for x in w.descendants(control_type='ComboBox') if x.is_visible()]
        def coords(x):
            r = x.rectangle()
            return (r.left, (r.top+r.bottom)//2)
        stage += ' '+str([coords(x) for x in labels])+' combos '+str([coords(x) for x in combos])[:110]
        if labels:
            r = labels[0].rectangle()
            nearby = [x for x in combos if abs(coords(x)[1]-(r.top+r.bottom)//2)<20
                      and r.right-8 <= coords(x)[0] < r.right+90]
            if nearby:
                box = min(nearby,key=coords)
                box.click_input()
            else:
                from pywinauto import mouse
                mouse.click(coords=(r.right+20,(r.top+r.bottom)//2))
        else:
            box = min(combos,key=lambda x: (coords(x)[1]//10,coords(x)[0]))
            box.click_input()
        time.sleep(.6)
        send_keys('{END}{ENTER}')
        time.sleep(3)
    expand_page()
    def query(term, dest):
        global stage
        stage = 'search '+term
        edits = [e for e in window().descendants(control_type='Edit') if e.is_visible() and e.is_enabled()]
        max(edits,key=lambda e:e.rectangle().width()).click_input()
        send_keys('^a')
        paste(term)
        time.sleep(3)
        if 'no hits found' in info().lower():
            (root/'evidence'/(dest+'.empty')).write_text(info(), encoding='utf-8')
            send_keys('{ENTER}')
            time.sleep(1)
            return ''
        return export(dest)
    from pywinauto import mouse
    def set_size(n):
        global stage
        stage = 'size '+' '.join(x.window_text()[:14] for x in window().descendants(control_type='Text') if x.is_visible() and re.search('size|freq|range|gram|slot',x.window_text(),re.I))
        label = next(x for x in window().descendants(control_type='Text')
                     if x.is_visible() and 'gramsiz' in re.sub('[^a-z]', '', x.window_text().lower()))
        r = label.rectangle()
        mouse.click(coords=(r.right+16,(r.top+r.bottom)//2))
        send_keys('^a'+str(n)+'{TAB}')
        time.sleep(.5)
    def start_gram(n):
        global stage
        edit = max([e for e in window().descendants(control_type='Edit') if e.is_visible() and e.is_enabled()],key=lambda e:e.rectangle().width())
        edit.click_input()
        send_keys('^a{BACKSPACE}')
        # Inspect the initial size.
        stage = 'gram '+str(n)
        next(x for x in window().descendants(control_type='Button')
             if x.window_text().replace('&','')=='Start' and x.is_visible()).click_input()
        time.sleep(15)
        export(f'g{n}.txt')
    def switch(tool):
        global stage
        stage = 'tab '+tool
        w=window()
        tabs = [x for x in w.descendants(control_type='TabItem') if x.is_visible()]
        stage += ' '+','.join(x.window_text()[:12] for x in tabs[:12])
        def norm(x):
            return re.sub('[^a-z]', '', x.lower())
        tab = next(x for x in tabs if norm(x.window_text()).startswith(tool))
        tab.click_input()
        time.sleep(2)
        if tool == "collocate": expand_page()
    switch('collocate')
    def layout():
        parts=[]
        for kind in ('Text','Spinner','ComboBox'):
            for x in window().descendants(control_type=kind):
                if not x.is_visible(): continue
                r=x.rectangle()
                if r.top<400: continue
                t=x.window_text()
                if kind=='Text' and not re.search('size|slot|freq|range|span|from|to
    switch('ngram')
    output('ng',layout())
    start_gram(2)
    summary = []
    for name in ['g2','c0']:
        lines = (root/'evidence'/(name+'.txt')).read_text(encoding='utf-8-sig').splitlines()
        header = next(line for line in lines if 'freq' in line.lower() and 'range' in line.lower())
        summary.append(str(len(lines))+' '+header.replace(chr(9),',')[:85])
    report(' / '.join(summary))
except Exception as err:
    frame = traceback.extract_tb(err.__traceback__)[-1]
    details = ''
    if stage in ('launch','window','license','open'):
        try: details = ' '+info()[:88]
        except Exception: pass
    if (root/'evidence/c0.txt').exists():
        lines=(root/'evidence/c0.txt').read_text(encoding='utf-8-sig').splitlines()
        details=' C'+str(len(lines))+' '+next((x for x in lines if 'Freq' in x and 'Range' in x),'')[:90].replace(chr(9),',')
    report(stage+' '+type(err).__name__+' line '+str(frame.lineno)+details)
    raise SystemExit(1)
,t,re.I): continue
                parts.append((t[:4] if kind=='Text' else kind[0])+str(r.left)+':'+str(r.top))
        return ' '.join(parts)[:186]
    def output(name,v):
        with open(os.environ['GITHUB_OUTPUT'],'a') as f: print(name+'='+v,file=f)
    output('layout',layout())
    query('mudang','c0.txt')
    switch('ngram')
    start_gram(2)
    summary = []
    for name in ['g2','c0']:
        lines = (root/'evidence'/(name+'.txt')).read_text(encoding='utf-8-sig').splitlines()
        header = next(line for line in lines if 'freq' in line.lower() and 'range' in line.lower())
        summary.append(str(len(lines))+' '+header.replace(chr(9),',')[:85])
    report(' / '.join(summary))
except Exception as err:
    frame = traceback.extract_tb(err.__traceback__)[-1]
    details = ''
    if stage in ('launch','window','license','open'):
        try: details = ' '+info()[:88]
        except Exception: pass
    if (root/'evidence/c0.txt').exists():
        lines=(root/'evidence/c0.txt').read_text(encoding='utf-8-sig').splitlines()
        details=' C'+str(len(lines))+' '+next((x for x in lines if 'Freq' in x and 'Range' in x),'')[:90].replace(chr(9),',')
    report(stage+' '+type(err).__name__+' line '+str(frame.lineno)+details)
    raise SystemExit(1)
