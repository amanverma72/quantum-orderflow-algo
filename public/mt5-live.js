(() => {
    const POLL_MS = 1500;
    let last = null;

    function setConnection(connected, account, terminal, error) {
        document.querySelectorAll('.sidebar-bottom .connection').forEach(box => {
            const strong = box.querySelector('strong');
            const small = box.querySelector('small');
            const dot = box.querySelector('.dot');
            if (connected) {
                if (strong) strong.textContent = 'MT5 Connected';
                if (small) small.textContent = account?.server || 'Live account';
                if (dot) dot.style.background = '#20d394';
            } else {
                if (strong) strong.textContent = 'MT5 Disconnected';
                if (small) small.textContent = 'Connect from Dashboard';
                if (dot) dot.style.background = '#ff5c70';
            }
        });
        document.querySelectorAll('.market-status').forEach(el => {
            el.textContent = connected
                ? (terminal?.trade_allowed ? '● MARKET DATA LIVE · ALGO ON' : '● MARKET DATA LIVE · ALGO OFF')
                : '● MT5 DISCONNECTED';
        });
        document.dispatchEvent(new CustomEvent('mt5:data', {detail:{connected, account, terminal, error, data:last}}));
    }

    async function poll() {
        try {
            const r = await fetch('/api/mt5/status', {cache:'no-store'});
            const data = await r.json();
            last = data;
            setConnection(Boolean(data.connected && data.success), data.account, data.terminal, data.error);
        } catch (e) {
            setConnection(false, null, null, e.message);
        }
    }

    window.QOAMT5 = { getData: () => last, refresh: poll };
    poll();
    setInterval(poll, POLL_MS);
})();
