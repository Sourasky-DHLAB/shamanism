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

    # Keep the rightmost controls on screen on hosted desktops.
    handle = win32gui.GetForegroundWindow()
    import win32api
    screen = win32api.GetSystemMetrics(0)
    r = window().rectangle()
    if r.right > screen:
        win32gui.SetWindowPos(handle,0,screen-r.width()-8,r.top,0,0,win32con.SWP_NOSIZE)
        time.sleep(1)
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
    def configure(values):
        global stage
        stage = 'settings'
        spins = sorted([x for x in window().descendants(control_type='Spinner') if x.is_visible()],
                       key=lambda x:x.rectangle().left)
        assert len(spins)==4
        actual=[]
        for box,value in zip(spins,values):
            if value is None: continue
            box.click_input(coords=(12,10))
            send_keys('^a'+str(value)+'{TAB}')
            time.sleep(.25)
            box.click_input(coords=(12,10))
            send_keys('^a^c')
            time.sleep(.25)
            win32clipboard.OpenClipboard()
            try:
                s=win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT)
                actual.append(s if re.fullmatch(r'[-+0-9LR ]{1,8}',s) else '?')
            finally:
                win32clipboard.CloseClipboard()
        return ','.join(actual)
    def start_gram(n):
        global stage
        config = configure([n,0,1,None])
        output('ng',config)
        stage = 'gram '+str(n)
        next(x for x in window().descendants(control_type='Button')
             if x.window_text().replace('&','')=='Start' and x.is_visible()).invoke()
        time.sleep(7)
        page = 1
        while True:
            stage = f'gram {n} page {page}'
            w = window()
            labels = [x for x in w.descendants(control_type='Text') if x.is_visible()
                      and 90<x.rectangle().top<190]
            stage += ' '+','.join(re.sub(r'[^0-9/]', '', x.window_text()) for x in labels)
            label = next(x for x in labels if len(re.findall(r'\d+',x.window_text().replace(',','')))==3)
            first,last,total = map(int,re.findall(r'\d+',label.window_text().replace(',','')))
            stage += f' {first}/{last}/{total}'
            assert first == (page-1)*5000+1 and last==min(page*5000,total)
            y = label.rectangle().top
            buttons = sorted([x for x in w.descendants(control_type='Button') if x.is_visible()
                              and abs(x.rectangle().top-y)<5],key=lambda x:x.rectangle().left)
            export(f'g{n}.txt' if page==1 else f'g{n}p{page}.txt')
            if last==total: break
            stage = f'next {n} page {page} controls {len(buttons)}'
            buttons[-1].invoke()
            time.sleep(4)
            page+=1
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
        expand_page()
    def output(name,v):
        with open(os.environ['GITHUB_OUTPUT'],'a') as f: print(name+'='+v,file=f)
    switch('collocate')
    stage = 'collocate thresholds'
    send_keys('^t')
    time.sleep(2)
    dlg=window()
    for x in dlg.descendants():
        if x.is_visible() and x.window_text().lower() in ('collocate','collocate settings','collocate tool'):
            x.click_input()
            time.sleep(1)
            break
    combos=sorted([x for x in dlg.descendants(control_type='ComboBox') if x.is_visible()],
                  key=lambda x:x.rectangle().top)
    stage += ' '+str(len(combos))
    if len(combos)!=5: raise RuntimeError('unexpected settings')
    for idx in [2,4]:
        combos[idx].click_input()
        time.sleep(.4)
        send_keys('{HOME}{ENTER}')
        time.sleep(.6)
    next(x for x in dlg.descendants(control_type='Button')
         if x.is_visible() and x.window_text().replace('&','')=='Apply').invoke()
    time.sleep(2)
    if window().handle == dlg.handle:
        send_keys('{ESC}')
        time.sleep(1)
    output('layout',str(screen)+' '+configure([4,4,1,None]))
    switch('ngram')
    edit = max([e for e in window().descendants(control_type='Edit') if e.is_visible() and e.is_enabled()],key=lambda e:e.rectangle().width())
    edit.click_input()
    send_keys('^a{BACKSPACE}')
    for n in [2,3,4,5]:
        start_gram(n)
    switch('collocate')
    for i,term in enumerate(['mudang','beautiful','ritual','무당','the']):
        query(term,f'c{i}.txt')
    report('Saved four sequence and five collocate tables')
except Exception as err:
    frame = traceback.extract_tb(err.__traceback__)[-1]
    details = ''
    if stage in ('launch','window','license','open'):
        try: details = ' '+info()[:88]
        except Exception: pass
    report(stage+' '+type(err).__name__+' line '+str(frame.lineno)+details)
    raise SystemExit(1)
