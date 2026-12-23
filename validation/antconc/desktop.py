import json, os, time, subprocess, pathlib, re, traceback
from pywinauto import Desktop
from pywinauto.keyboard import send_keys
import win32clipboard, win32gui, win32con
root = pathlib.Path.cwd()
files = sorted((root/'evidence/corpus').glob('*.txt'))
assert len(files) in (26,500)
ui = Desktop(backend='uia')
stage = 'launch'
def report(msg):
    msg = re.sub(r'[^a-zA-Z0-9 .,:_/-]', ' ', str(msg))[:205]
    print(msg,flush=True)
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        print(__import__('sys').argv[1]+'='+msg,file=out)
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
        time.sleep(2)
        if window().class_name() != '#32770': raise RuntimeError('save dialog')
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
        stage = 'search '+term+' '+window().class_name()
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
    plan=json.loads((root/'evidence/plan.json').read_text(encoding='utf8'))
    width=None
    order_info=''
    for i,case in enumerate(plan):
        if width!=case['w']:
            width=case['w']
            stage='width '+str(width)+' '+window().class_name()
            spin=next(x for x in window().descendants(control_type='Spinner') if x.is_visible())
            spin.element_info.element.SetFocus()
            time.sleep(.5)
            send_keys('^a'+str(width)+'{TAB}')
            time.sleep(2)
            if not any(x.is_visible() and x.is_enabled() for x in window().descendants(control_type='Edit')):
                stage += ' '+window().class_name()+' '+window().window_text()[:25]
                send_keys('{ESC}')
                time.sleep(1)
                focus_app()
        if window().class_name()=='QMessageBox':
            send_keys('{ENTER}')
            time.sleep(1)
        if case['sort']!='archive':
            stage='sort '+case['sort']
            boxes=[x for x in window().descendants(control_type='ComboBox') if x.is_visible()]
            box=min(boxes,key=lambda x:(x.rectangle().left,x.rectangle().top))
            box.click_input()
            time.sleep(.6)
            option=next((x for x in window().descendants(control_type='ListItem')
                         if x.is_visible() and x.window_text().strip().lower()=='sort to '+case['sort']),None)
            if option is None: raise RuntimeError('sort preset not found')
            choices=[x.window_text().strip().lower() for x in option.parent().children(control_type='ListItem')]
            index=choices.index('sort to '+case['sort'])
            send_keys('{HOME}'+'{DOWN}'*index+'{ENTER}')
            time.sleep(1)
            if window().class_name()=='Progman': focus_app()
            time.sleep(1)
            controls=[x for x in window().descendants() if x.is_visible()
                      and x.element_info.control_type in ('RadioButton','CheckBox','Button','Text')
                      and re.search('freq|value|order',x.window_text(),re.I)]
            order_info=','.join(x.element_info.control_type[0]+x.window_text() for x in controls)[:85]
            value=next((x for x in controls if 'value' in x.window_text().lower()),None)
            if value:
                value.click_input()
                time.sleep(1)
            else:
                report(order_info)
        if case['exact']:
            stage='case'
            check=next(x for x in window().descendants(control_type='CheckBox') if x.is_visible() and x.window_text().replace('&','').strip()=='Case')
            if not check.get_toggle_state(): check.click_input()
        if window().class_name()=='QMessageBox':
            send_keys('{ENTER}')
            time.sleep(1)
        query(case['q'],f'q{i}.txt')
    if len(files)==26:
        with open(os.environ['GITHUB_OUTPUT'],'a',encoding='utf8') as f:
            print('order='+(order_info or 'no order controls'),file=f)
    report('Exported all queries')
except Exception as err:
    frame = traceback.extract_tb(err.__traceback__)[-1]
    details = ''
    if stage in ('launch','window','license','open'):
        try: details = ' '+info()[:88]
        except Exception: pass
    report(stage+' '+type(err).__name__+' line '+str(frame.lineno)+details)
    raise SystemExit(1)
