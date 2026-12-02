import os
"""Crunchi screen tests — run the real pages in demo mode (no database, nothing leaves the browser).

Usage:  pip install playwright && playwright install chromium
        python3 tests/ui/test_demo.py            (starts its own local server on a free port)
Each test prints PASS/FAIL; the exit code is the number of failures.
"""
import contextlib, functools, http.server, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'public')
B = None  # set once the local server has a free port
SEED = """()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5')); s.cols.customers['memb1']={name:'Rami',memberId:'CR-00042',phone:'+96171555666',points:100};
  s.cols.settings.site.pointsPerDollar=1; s.cols.settings.site.pos={lbpRate:89500,roundLbp:5000,maxDiscountPct:20};
  s.cols.ingredients={'ing1':{name:'Milk',unit:'ml',stock:1000,cost:0.001,active:true}}; localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}"""
DB = "JSON.parse(localStorage.getItem('crunchiDemoDB5')).cols"


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=ROOT)
    global B
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    B = f'http://127.0.0.1:{httpd.server_address[1]}/'
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def owner_with_shift(ctx):
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e))); pg.on('dialog', lambda d: d.accept('Wrong item'))
    pg.goto(B + '?demo'); pg.wait_for_timeout(1000)
    pg.click('#acctBtn'); pg.click('[data-auth="register"] >> nth=0')
    pg.fill('#rName', 'Jad'); pg.fill('#rPhone', '70628318'); pg.fill('#rPw', 'secret123'); pg.check('#rTerms'); pg.click('#fReg button[type=submit]'); pg.wait_for_timeout(1200)
    pg.evaluate(SEED)
    pg.goto(B + 'pos.html?demo'); pg.wait_for_timeout(1200); pg.fill('#oUsd', '20'); pg.fill('#oLbp', '500000'); pg.click('#openBtn'); pg.wait_for_timeout(800)
    return pg


def add_item(pg, n=1):
    pg.locator('#grid .it').nth(n).click(); pg.wait_for_timeout(150)
    if pg.is_visible('#modal.on'): pg.click('#pkAdd')


def t_counter_sale_points_and_change(pg):
    add_item(pg)
    pg.fill('#mq', '42'); pg.press('#mq', 'Enter'); pg.wait_for_timeout(400)
    assert 'Rami' in pg.inner_text('#memberBox'), 'member found by short id'
    pg.click('#payCash'); pg.fill('#cLbp', '1000000'); pg.dispatch_event('#cLbp', 'input')
    assert 'Change' in pg.inner_text('#chg'), 'change shown'
    pg.click('#cOk'); pg.wait_for_timeout(600)
    pts = pg.evaluate(DB)['customers']['memb1']['points']
    assert pts == 107, f'points after $7.50 sale: {pts}'
    pg.click('#mbox [data-close]')


def t_underpaid_blocked(pg):
    add_item(pg); pg.click('#payCash'); pg.fill('#cUsd', '1'); pg.dispatch_event('#cUsd', 'input')
    assert pg.is_disabled('#cOk'), 'complete disabled when underpaid'
    pg.click('#mbox [data-close]'); pg.click('#clearBtn')


def t_offline_then_sync(pg):
    pg.evaluate('window.__crunchiOffline=true')
    add_item(pg); pg.click('#payCard'); pg.click('#pOk'); pg.wait_for_timeout(500); pg.click('#mbox [data-close]')
    pg.click('#moreBtn'); pg.click('#pPaid'); pg.fill('#poAmt', '100000'); pg.fill('#poNote', 'Ice'); pg.click('#poOk'); pg.wait_for_timeout(300)
    assert 'waiting' in pg.inner_text('#net'), 'queued while offline'
    pg.evaluate("window.__crunchiOffline=false; window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(1500)
    assert pg.inner_text('#net').strip() == '● Online', 'queue synced'


def t_online_order_flow(ctx, pg):
    cust = ctx.new_page(); cust.goto(B + '?demo'); cust.wait_for_timeout(800)
    cust.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5')); s.cols.orders['webord12345']={uid:'memb1',name:'Rami',memberId:'CR-00042',mode:'Pickup',status:'new',payment:'cash',paid:false,subtotal:14,total:14,
      items:[{name:'Sushi Crepe',price:7,q:2}],createdAt:{_ts:Date.now()}}; localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}""")
    pg.wait_for_timeout(1500)
    assert pg.is_visible('#orderAlert'), 'new-order banner'
    pg.click('#orderAlert'); pg.click('[data-oa="preparing"]'); pg.wait_for_timeout(500)
    assert 'PICKUP ORDER' in pg.evaluate('window.__prints.join("")'), 'ticket printed on accept'
    before = pg.evaluate(DB)['customers']['memb1']['points']
    pg.click('[data-oa="complete"]'); pg.click('#ocCash'); pg.fill('#cUsd', '20'); pg.dispatch_event('#cUsd', 'input'); pg.click('#cOk'); pg.wait_for_timeout(800)
    assert pg.evaluate(DB)['customers']['memb1']['points'] == before + 14, 'online order points'
    cust.close()


def t_order_source_and_double_entry(ctx, pg):
    cust = ctx.new_page(); cust.goto(B + '?demo'); cust.wait_for_timeout(800)
    cust.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5')); s.cols.orders['webordAB12C']={uid:'memb1',name:'Rami',memberId:'CR-00042',mode:'Pickup',status:'new',payment:'cash',paid:false,subtotal:9,total:9,
      items:[{name:'Mojito',price:4.5,q:2}],createdAt:{_ts:Date.now()}}; localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}""")
    pg.wait_for_timeout(1500); cust.close()
    if pg.is_visible('#orderAlert'): pg.click('#orderAlert'); pg.click('#mbox [data-close]')
    pg.click('[data-ch="whatsapp"]'); pg.fill('#waNo', 'ab12c'); pg.press('#waNo', 'Enter'); pg.wait_for_timeout(400)
    assert pg.is_visible('#mbox [data-online]'), 'WhatsApp order number opens the existing app order'
    pg.click('#mbox [data-close]')
    pg.fill('#mq', '42'); pg.press('#mq', 'Enter'); pg.wait_for_timeout(400)
    assert 'already has an app order' in pg.inner_text('#srcBox'), 'double-entry warning'
    add_item(pg); pg.click('#payCard'); pg.click('#pOk'); pg.wait_for_timeout(500); pg.click('#mbox [data-close]')
    chans = [o.get('channel') for o in pg.evaluate(DB)['orders'].values() if o.get('source') == 'pos']
    assert 'whatsapp' in chans, f'sale saved with source WhatsApp: {chans}'
    assert pg.evaluate("document.querySelector('[data-ch=walkin]').getAttribute('aria-pressed')") == 'true', 'source resets to walk-in'


def t_counter_delivery_order(pg):
    pg.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5')); s.cols.settings.site.delivery={enabled:true,minOrder:0,areas:[{name:'Deir Qanoun El Nahr / دير قانون النهر',fee:1},{name:'Tyre / صور',fee:3}]}; localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}""")
    pg.reload(); pg.wait_for_timeout(1500)
    add_item(pg)
    pg.click('[data-md="Delivery"]'); pg.wait_for_timeout(300)
    pg.fill('#dName', 'Ali'); pg.fill('#dPhone', '71 222 333'); pg.select_option('#dArea', 'Tyre'); pg.fill('#dAddr', 'Near the school, bldg 4'); pg.click('#dOk2')
    assert 'Delivery (Tyre)' in pg.inner_text('#tot'), 'delivery fee shown in totals'
    assert pg.is_visible('#paySend') and not pg.is_visible('#payCash'), 'send button replaces payment'
    n0 = pg.evaluate('window.__prints.length'); pg.click('#paySend'); pg.wait_for_timeout(800)
    t = pg.evaluate('window.__prints[window.__prints.length-1]')
    assert pg.evaluate('window.__prints.length') == n0 + 1, 'ticket printed on send'
    assert 'pgcut' in pg.inner_html('#receipt'), 'driver ticket on its own page by default'
    for part in ['DELIVERY', 'Ali', '71 222 333', 'Tyre', 'Near the school', 'PAY ON DELIVERY', 'DELIVER TO', 'Delivery fee', 'DRIVER TICKET']:
        assert part in t, f'ticket shows {part}'
    assert '<img' in pg.inner_html('#receipt'), 'location QR rendered on ticket'
    if os.environ.get('SHOT'):
        pg.evaluate("()=>{const r=document.getElementById('receipt');r.style.cssText='display:block!important;position:fixed;inset:0 auto auto 0;width:300px;z-index:99999;background:#fff;color:#000;padding:10px;font:12px monospace;max-height:none';}")
        pg.set_viewport_size({'width': 1280, 'height': 1900}); pg.locator('#receipt').screenshot(path=os.environ['SHOT'])
        pg.evaluate("()=>{document.getElementById('receipt').style.cssText=''}"); pg.emulate_media(media='print')
        open(os.environ['SHOT'] + '.pdf', 'wb').write(pg.pdf(width='80mm', print_background=True)); pg.emulate_media(media='screen')
    o = [x for x in pg.evaluate(DB)['orders'].values() if x.get('source') == 'counter'][-1]
    assert o['deliveryFee'] == 3 and o['status'] == 'preparing', f'order saved for later: {o.get("deliveryFee")} {o.get("status")}'
    assert pg.evaluate("document.querySelector('[data-md=now]').getAttribute('aria-pressed')") == 'true', 'counter back to normal sale'


def t_delivery_from_member_id(pg):
    pg.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5')); s.cols.customers['memb1'].addresses=[{id:'a1',label:'Home',area:'Deir Qanoun El Nahr',details:'Main road, blue gate'},{id:'a2',label:'Work',area:'Tyre',details:'Hamra st, 2nd floor',lat:33.27,lng:35.2}]; localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}""")
    pg.reload(); pg.wait_for_timeout(1500)
    add_item(pg)
    pg.click('[data-md="Delivery"]'); pg.wait_for_timeout(300)
    pg.fill('#dq', '42'); pg.press('#dq', 'Enter'); pg.wait_for_timeout(600)
    assert pg.input_value('#dName') == 'Rami' and '555' in pg.input_value('#dPhone'), 'name + phone filled from member ID'
    assert 'blue gate' in pg.input_value('#dAddr'), 'first saved address filled'
    pg.click('[data-sa="1"]')
    assert pg.input_value('#dArea') == 'Tyre' and 'q=33.27,35.2' in pg.input_value('#dLoc'), 'second address with map pin'
    pg.click('#dOk2'); pg.click('#paySend'); pg.wait_for_timeout(800)
    o = [x for x in pg.evaluate(DB)['orders'].values() if x.get('source') == 'counter'][-1]
    assert o['uid'] == 'memb1' and o['memberId'] == 'CR-00042' and o['area'] == 'Tyre' and o['deliveryFee'] == 3, f'order linked to member: {o.get("uid")} {o.get("area")}'
    assert 'q=33.27,35.2' in o['location'], 'map pin saved on order'


def set_demo(pg, js):
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('crunchiDemoDB5'));" + js + ";localStorage.setItem('crunchiDemoDB5',JSON.stringify(s));}")


def t_drivers(pg):
    set_demo(pg, "s.cols.config={drivers:{list:[{name:'Hassan',phone:'70111222'}]}}")
    pg.reload(); pg.wait_for_timeout(1800)
    pg.click('#onlineBtn'); pg.wait_for_timeout(400)
    pg.locator('[data-oa="out"]').first.click(); pg.wait_for_timeout(300)
    pg.click('[data-drv="0"]'); pg.wait_for_timeout(900)
    out = [x for x in pg.evaluate(DB)['orders'].values() if x.get('status') == 'out']
    assert out and out[0]['driver'] == 'Hassan', f'order out with driver: {out}'
    assert 'Hassan' in pg.inner_text('#mbox') and 'Out' in pg.inner_text('#mbox'), 'online list shows the driver'
    pg.click('#mbox [data-close]'); pg.click('#moreBtn'); pg.click('#pDrv'); pg.wait_for_timeout(800)
    assert 'Carrying' in pg.inner_text('#mbox') and 'Hassan' in pg.inner_text('#mbox'), 'drivers panel shows cash carried'
    pg.click('#mbox [data-close]'); pg.click('#onlineBtn'); pg.wait_for_timeout(400)
    pg.locator('button:has-text("Delivered: take the cash")').first.click(); pg.click('#ocCash'); pg.fill('#cUsd', '50'); pg.dispatch_event('#cUsd', 'input'); pg.click('#cOk'); pg.wait_for_timeout(900)
    o = pg.evaluate(DB)['orders']
    done = [x for x in o.values() if x.get('driver') == 'Hassan']
    assert done[0]['status'] == 'completed' and done[0].get('completedAt'), f'delivered order completed: {done[0].get("status")}'
    if pg.is_visible('#modal.on'): pg.click('#mbox [data-close]')


def t_receipt_arabic(pg):
    set_demo(pg, "s.cols.settings.site.pos=Object.assign(s.cols.settings.site.pos||{}, {receiptLang:'ar'})")
    pg.reload(); pg.wait_for_timeout(1800)
    add_item(pg); pg.click('#payCash'); pg.fill('#cUsd', '20'); pg.dispatch_event('#cUsd', 'input'); pg.click('#cOk'); pg.wait_for_timeout(700)
    last = pg.evaluate('window.__prints[window.__prints.length-1]')
    assert 'المجموع' in last and 'TOTAL' not in last, 'Arabic receipt'
    set_demo(pg, "s.cols.settings.site.pos.receiptLang='both'"); pg.reload(); pg.wait_for_timeout(1800)
    add_item(pg); pg.click('#payCash'); pg.fill('#cUsd', '20'); pg.dispatch_event('#cUsd', 'input'); pg.click('#cOk'); pg.wait_for_timeout(700)
    last = pg.evaluate('window.__prints[window.__prints.length-1]')
    assert 'TOTAL / المجموع' in last, 'English + Arabic receipt'
    set_demo(pg, "s.cols.settings.site.pos.receiptLang='en'"); pg.reload(); pg.wait_for_timeout(1800)


def t_app_promo(ctx):
    c = ctx.new_page(); c.errors = []; c.on('pageerror', lambda e: c.errors.append(str(e)))
    c.goto(B + '?demo'); c.wait_for_timeout(800)
    set_demo(c, "s.cols.promos={SAVE10:{type:'pct',value:10,minOrder:0,perCustomer:1,active:true}}; s.cols.settings.site.open=true; s.cols.settings.site.schedule={auto:false}")
    c.reload(); c.wait_for_timeout(1500)
    c.locator('[data-add]').first.click(); c.locator('[data-add]').first.click(); c.wait_for_timeout(300)
    c.fill('#promoIn', 'save10'); c.click('#promoBtn'); c.wait_for_timeout(600)
    assert c.is_visible('#discRow'), 'discount shown at checkout'
    if c.locator('[data-mode="Pickup"]').count(): c.click('[data-mode="Pickup"]')
    c.click('#placeBtn'); c.wait_for_timeout(1200)
    o = [x for x in c.evaluate(DB)['orders'].values() if x.get('promo') == 'SAVE10']
    assert o and abs(o[0]['discount'] - round(o[0]['subtotal'] * 0.1, 2)) < 0.01 and abs(o[0]['total'] - (o[0]['subtotal'] - o[0]['discount'])) < 0.01, f'promo applied on order: {o}'
    if c.is_visible('#sent.on'): c.click('#sent [data-close]')
    c.goto(B + '?demo#order'); c.wait_for_timeout(1200)
    c.locator('[data-add]').first.click(); c.fill('#promoIn', 'SAVE10'); c.click('#promoBtn'); c.wait_for_timeout(600)
    assert not c.is_visible('#discRow'), 'second use blocked'
    assert not c.errors, f'app errors: {c.errors}'
    c.close()


def t_suppliers(ctx):
    a = ctx.new_page(); a.errors = []; a.on('pageerror', lambda e: a.errors.append(str(e)))
    a.goto(B + 'admin.html?demo#suppliers'); a.wait_for_timeout(1200)
    set_demo(a, "s.cols.ingredients=Object.assign(s.cols.ingredients||{}, {milk:{name:'Milk',unit:'ml',stock:0,cost:0}})")
    a.reload(); a.wait_for_timeout(1500)
    a.click('#spNew'); a.fill('#suN', 'Hallab Dairy'); a.fill('#suP', '70 123 456'); a.click('#suOk'); a.wait_for_timeout(900)
    a.click('#spBuy'); a.wait_for_timeout(300)
    a.select_option('[data-bi]', 'milk'); a.fill('[data-bq]', '10000'); a.fill('[data-bc]', '30')
    a.click('#bAddO'); a.fill('[data-oc]', 'Packaging'); a.fill('[data-on]', 'cups'); a.fill('[data-oa]', '12')
    a.click('[data-bp="part"]'); a.fill('#bPart', '20'); a.click('#bOk'); a.wait_for_timeout(1200)
    txt = a.inner_text('#sheetBox')
    assert 'You owe $22.00' in txt, 'statement after purchase: ' + txt[:300]
    a.click('#sheet [data-close]'); a.wait_for_timeout(800)
    a.click('#spPay'); a.fill('#pyAmt', '895000'); a.select_option('#pyCur', 'LBP'); a.fill('#pyRate', '89500'); a.click('#pyOk'); a.wait_for_timeout(1200)
    assert 'You owe $12.00' in a.inner_text('#sheetBox'), 'balance after LBP payment'
    db = a.evaluate(DB)
    assert db['ingredients']['milk']['stock'] == 10000, 'milk added to stock'
    assert any(e.get('supplierId') and e['amountUsd'] == 12 for e in db['expenses'].values()), 'cups recorded as expense'
    assert not a.errors, f'admin errors: {a.errors}'
    a.close()


def t_builder_multi(pg):
    n0 = pg.locator('#lines .ln').count()
    pg.click('[data-tab="__build"]'); pg.wait_for_timeout(200)
    pg.locator('[data-base]').first.click(); pg.wait_for_timeout(200)
    pg.locator('[data-bf]').nth(0).click(); pg.click('#bkAdd'); pg.wait_for_timeout(200)
    assert pg.is_visible('#modal.on') and pg.locator('[data-bf][aria-pressed="true"]').count() == 0, 'builder stays open, choices cleared'
    pg.locator('[data-bf]').nth(1).click(); pg.locator('[data-bt]').first.click(); pg.click('#bkAdd'); pg.wait_for_timeout(200)
    assert '2 added' in pg.inner_text('#mbox'), 'counter of sweets added'
    pg.click('#bkDone'); pg.wait_for_timeout(200)
    assert not pg.is_visible('#modal.on') and pg.locator('#tabs [aria-pressed="true"]').inner_text().endswith('Build your sweet'), 'still on Build your sweet'
    assert pg.locator('#lines .ln').count() == n0 + 2, 'two different sweets on the ticket'
    pg.click('#clearBtn'); pg.wait_for_timeout(200)
    pg.locator('#tabs [data-tab]').first.click(); pg.wait_for_timeout(200)


def t_require_email(ctx):
    c = ctx.new_page(); c.errors = []; c.on('pageerror', lambda e: c.errors.append(str(e)))
    c.goto(B + '?demo'); c.wait_for_timeout(800)
    set_demo(c, "s.cols.settings.site.requireEmail=true; s.cols.settings.site.emailVerifyEnabled=true; s.cols.settings.site.open=true; s.cols.settings.site.schedule={auto:false}")
    c.reload(); c.wait_for_timeout(1500)
    c.locator('[data-add]').first.click(); c.wait_for_timeout(300)
    assert 'Verify your email' in c.inner_text('#placeBtn') and c.is_visible('#emailGate'), 'checkout asks for email verification'
    n0 = len(c.evaluate(DB)['orders']); c.click('#placeBtn'); c.wait_for_timeout(800)
    assert len(c.evaluate(DB)['orders']) == n0, 'no order without a verified email'
    set_demo(c, "Object.values(s.cols.customers).forEach(x=>x.emailVerified=true)"); c.reload(); c.wait_for_timeout(1500)
    assert 'Verify' not in c.inner_text('#placeBtn') and not c.is_visible('#emailGate'), 'verified member can order'
    set_demo(c, "s.cols.settings.site.requireEmail=false"); assert not c.errors, c.errors
    c.close()


def t_edit_within_60s(ctx):
    c = ctx.new_page(); c.errors = []; c.on('pageerror', lambda e: c.errors.append(str(e)))
    c.goto(B + '?demo'); c.wait_for_timeout(800)
    set_demo(c, "s.cols.settings.site.open=true; s.cols.settings.site.schedule={auto:false}; s.cols.settings.site.requireEmail=false")
    c.reload(); c.wait_for_timeout(1500)
    c.locator('[data-add]').first.click(); c.wait_for_timeout(200)
    if c.locator('[data-mode="Pickup"]').count(): c.click('[data-mode="Pickup"]')
    c.fill('#notes', 'no sugar'); c.click('#placeBtn'); c.wait_for_timeout(1200)
    assert c.is_visible('#sentEdit') and 'Change my order' in c.inner_text('#sentEdit'), 'change button with countdown'
    first = [k for k, x in c.evaluate(DB)['orders'].items() if x.get('notes') == 'no sugar' and x.get('status') == 'new']
    c.click('#sentEdit'); c.wait_for_timeout(900)
    o = c.evaluate(DB)['orders'][first[0]]
    assert o['status'] == 'cancelled' and o.get('editedByCustomer'), 'old order withdrawn'
    assert c.locator('#lines .line').count() >= 1 and c.input_value('#notes') == 'no sugar', 'cart refilled with the order'
    c.locator('[data-add]').nth(1).click(); c.click('#placeBtn'); c.wait_for_timeout(1200)
    new = [x for x in c.evaluate(DB)['orders'].values() if x.get('notes') == 'no sugar' and x.get('status') == 'new']
    assert new and len(new[0]['items']) == 2, 'changed order placed again'
    if c.is_visible('#sent.on'): c.click('#sent [data-close]')
    set_demo(c, "Object.values(s.cols.orders).forEach(o=>{ if(o.status==='new') o.placedAt=Date.now()-90000 })")
    c.reload(); c.wait_for_timeout(1500)
    assert c.locator('#history [data-ed]').count() == 0, 'no change button after 60 seconds'
    assert not c.errors, c.errors
    c.close()


def t_cash_up(pg):
    pg.click('#shiftBtn'); pg.wait_for_timeout(600)
    txt = pg.inner_text('#mbox')
    assert 'incl. app & delivery orders' in txt and 'Paid out of drawer' in txt, 'shift summary includes online + paid-out'
    pg.fill('#kUsd', '0'); pg.fill('#kLbp', '0'); pg.click('#kClose'); pg.wait_for_timeout(800)
    assert pg.is_visible('#sOpen'), 'shift closed'
    assert 'Z REPORT' in pg.evaluate('window.__prints[window.__prints.length-1]'), 'Z report printed'


def t_admin_screens(ctx):
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)))
    for tab in ['dash', 'reports', 'orders', 'stock', 'expenses', 'suppliers', 'promos', 'settings']:
        pg.goto(B + f'admin.html?demo#{tab}'); pg.wait_for_timeout(1300)
        assert 'Loading' not in pg.inner_text('#view')[:200] or tab == 'settings', f'{tab} rendered'
    assert not pg.errors, f'admin errors: {pg.errors}'


def main():
    httpd = serve(); fails = 0
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('CHROME_CHANNEL') or None)
        ctx = b.new_context(viewport={'width': 1024, 'height': 760})
        ctx.add_init_script("window.__prints=[]; window.print=()=>{ window.__prints.push(document.getElementById('receipt').innerText); };")
        pg = owner_with_shift(ctx)
        tests = [('counter sale, points, change', lambda: t_counter_sale_points_and_change(pg)), ('build several sweets in a row', lambda: t_builder_multi(pg)), ('underpaid cash blocked', lambda: t_underpaid_blocked(pg)),
                 ('offline then sync', lambda: t_offline_then_sync(pg)), ('online order flow', lambda: t_online_order_flow(ctx, pg)), ('order source + double-entry guard', lambda: t_order_source_and_double_entry(ctx, pg)), ('counter delivery order + ticket', lambda: t_counter_delivery_order(pg)), ('delivery from member ID + saved address', lambda: t_delivery_from_member_id(pg)),
                 ('driver out + drivers panel + delivered', lambda: t_drivers(pg)), ('receipt in Arabic / both', lambda: t_receipt_arabic(pg)), ('app promo code', lambda: t_app_promo(ctx)), ('require verified email (app)', lambda: t_require_email(ctx)), ('change order within 60 seconds', lambda: t_edit_within_60s(ctx)), ('suppliers: purchase, part-paid, LBP payment', lambda: t_suppliers(ctx)),
                 ('cash-up + Z report', lambda: t_cash_up(pg)), ('admin screens load', lambda: t_admin_screens(ctx))]
        for name, fn in tests:
            try: fn(); print('PASS', name)
            except Exception as e: fails += 1; print('FAIL', name, '-', e)
        if pg.errors: fails += 1; print('FAIL page errors on counter:', pg.errors)
        b.close()
    httpd.shutdown(); print(f'\n{len(tests) - min(fails, len(tests))}/{len(tests)} passed'); sys.exit(fails)


if __name__ == '__main__':
    main()
