import json, os, time, subprocess, pathlib, re, traceback
from pywinauto import Desktop
from pywinauto.keyboard import send_keys
import win32clipboard, win32gui, win32con
root = pathlib.Path.cwd()
files = sorted((root/'evidence/corpus').glob('*.txt'))
assert len(files)==30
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
    wins[0].set_focus()
    stage = 'window'
    print(ascii(info()))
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
        print(ascii(info()))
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
             if re.match(r'^\d\d_', x.window_text())]
    # UI Automation only exposes the visible part of a virtualized list.
    if not items: raise RuntimeError('No fixture files visible')
    items[0].click_input()
    send_keys('^a')
    time.sleep(1)
    if not all(item.is_selected() for item in items):
        raise RuntimeError('Incomplete visible selection')
    send_keys('{ENTER}')
    time.sleep(6)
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
        time.sleep(3)
    file_warning()
    stage = 'search'
    print(ascii(info()))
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
        print(ascii(text[:500]))
        report(name+' '+text[:160])
        if 'results have been sav' in info().lower():
            send_keys('{ENTER}')
            time.sleep(1)
        return text

    send_keys('^1')
    time.sleep(1)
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
    hits = query('mudang','hits.txt')
    query('beautiful','beautiful.txt')
    query('ritual','ritual.txt')
    query('go go','overlap.txt')
    query('무당','korean.txt')
    query('spirit world','phrase.txt')
    query('beautiful beautiful','repeat.txt')
    query('boundary marker','boundary.txt')
    stage = 'Word'
    send_keys('^7')
    time.sleep(2)
    edits = [e for e in window().descendants(control_type='Edit') if e.is_visible() and e.is_enabled() and e.rectangle().width()>140]
    if edits:
        edit = max(edits,key=lambda e:e.rectangle().width())
        if edit.window_text() in ('boundary marker','spirit world','mudang'):
            edit.click_input()
            send_keys('^a{BACKSPACE}')
    start = next(x for x in window().descendants(control_type='Button') if x.window_text().replace('&','')=='Start' and x.is_visible())
    start.click_input()
    time.sleep(4)
    words = export('word.txt')
    report('W '+words[:95]+' K '+hits[:100])
except Exception as err:
    traceback.print_exc()
    report(stage+' '+str(err)[:65])
    try: report(stage+' '+str(err)[:45]+' '+info())
    except Exception: pass
    raise
