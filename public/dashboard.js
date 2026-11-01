
/* ====================================
   AUTHENTICATION CHECK
==================================== */

async function checkUser() {

    try {

        const response =
            await fetch(
                "/api/me"
            );


        const data =
            await response.json();


        if (!data.loggedIn) {

            window.location.href =
                "/";

            return;

        }


        document.getElementById(
            "userWelcome"
        ).textContent =
            `Welcome back, ${data.user.name}`;

    }

    catch (error) {

        console.error(error);

        window.location.href =
            "/";

    }

}


checkUser();


/* ====================================
   LOGOUT
==================================== */

document
    .getElementById(
        "logoutButton"
    )
    .addEventListener(
        "click",
        async () => {

            try {

                await fetch(
                    "/api/logout",
                    {
                        method:
                            "POST"
                    }
                );

            }

            finally {

                window.location.href =
                    "/";

            }

        }
    );


/* ====================================
   DEMO XAUUSD PRICE
==================================== */

let currentPrice =
    2648.74;


let priceHistory = [];
let candles = [];


for (
    let i = 0;
    i < 80;
    i++
) {

    currentPrice +=
        (Math.random() - 0.48) *
        1.2;


    priceHistory.push(
        currentPrice
    );

}


/* ====================================
   CANVAS
==================================== */

const canvas =
    document.getElementById(
        "priceChart"
    );


const ctx =
    canvas.getContext(
        "2d"
    );


/* ====================================
   DRAW CHART
==================================== */

/* ====================================
   DRAW M5 CANDLE CHART
==================================== */

function drawChart() {

    const width =
        canvas.clientWidth;

    const height =
        canvas.clientHeight;

    if (
        width <= 0 ||
        height <= 0
    ) {
        return;
    }

    if (
        !Array.isArray(candles) ||
        candles.length === 0
    ) {
        return;
    }

    const ratio =
        window.devicePixelRatio || 1;

    canvas.width =
        width * ratio;

    canvas.height =
        height * ratio;

    ctx.setTransform(
        ratio,
        0,
        0,
        ratio,
        0,
        0
    );

    ctx.clearRect(
        0,
        0,
        width,
        height
    );


    /* ====================
       PRICE RANGE
    ==================== */

    const maximum =
        Math.max(
            ...candles.map(
                candle => candle.high
            )
        );

    const minimum =
        Math.min(
            ...candles.map(
                candle => candle.low
            )
        );

    const range =
        maximum - minimum || 1;

    const padding = 20;


    /* ====================
       GRID
    ==================== */

    ctx.strokeStyle =
        "#1c2530";

    ctx.lineWidth = 1;

    for (
        let i = 1;
        i <= 5;
        i++
    ) {

        const y =
            (height / 5) * i;

        ctx.beginPath();

        ctx.moveTo(
            0,
            y
        );

        ctx.lineTo(
            width,
            y
        );

        ctx.stroke();
    }


    /* ====================
       CANDLE SETTINGS
    ==================== */

    const chartWidth =
        width - padding * 2;

    const candleSpace =
        chartWidth / candles.length;

    const candleWidth =
        Math.max(
            2,
            candleSpace * 0.65
        );


    /* ====================
       DRAW CANDLES
    ==================== */

    candles.forEach(
        (candle, index) => {

            const x =
                padding +
                index * candleSpace +
                candleSpace / 2;

            const open =
                candle.open;

            const high =
                candle.high;

            const low =
                candle.low;

            const close =
                candle.close;


            /* ====================
               PRICE TO Y
            ==================== */

            const yHigh =
                height -
                padding -
                (
                    (high - minimum) /
                    range
                ) *
                (
                    height -
                    padding * 2
                );

            const yLow =
                height -
                padding -
                (
                    (low - minimum) /
                    range
                ) *
                (
                    height -
                    padding * 2
                );

            const yOpen =
                height -
                padding -
                (
                    (open - minimum) /
                    range
                ) *
                (
                    height -
                    padding * 2
                );

            const yClose =
                height -
                padding -
                (
                    (close - minimum) /
                    range
                ) *
                (
                    height -
                    padding * 2
                );


            /* ====================
               BULL / BEAR
            ==================== */

            const bullish =
                close >= open;


            if (bullish) {

                ctx.strokeStyle =
                    "#20d394";

                ctx.fillStyle =
                    "#20d394";

            } else {

                ctx.strokeStyle =
                    "#ff4d6d";

                ctx.fillStyle =
                    "#ff4d6d";
            }


            /* ====================
               WICK
            ==================== */

            ctx.beginPath();

            ctx.moveTo(
                x,
                yHigh
            );

            ctx.lineTo(
                x,
                yLow
            );

            ctx.stroke();


            /* ====================
               BODY
            ==================== */

            const bodyTop =
                Math.min(
                    yOpen,
                    yClose
                );

            const bodyBottom =
                Math.max(
                    yOpen,
                    yClose
                );

            const bodyHeight =
                Math.max(
                    1,
                    bodyBottom -
                    bodyTop
                );


            ctx.fillRect(
                x -
                candleWidth / 2,

                bodyTop,

                candleWidth,

                bodyHeight
            );
        }
    );


    /* ====================
       CURRENT PRICE
    ==================== */

    if (
        typeof currentPrice ===
        "number"
    ) {

        const priceY =
            height -
            padding -
            (
                (currentPrice -
                    minimum) /
                range
            ) *
            (
                height -
                padding * 2
            );


        ctx.strokeStyle =
            "#20d394";

        ctx.lineWidth = 1;

        ctx.setLineDash([
            4,
            4
        ]);

        ctx.beginPath();

        ctx.moveTo(
            0,
            priceY
        );

        ctx.lineTo(
            width,
            priceY
        );

        ctx.stroke();

        ctx.setLineDash([]);


        /* ====================
           PRICE LABEL
        ==================== */

        ctx.fillStyle =
            "#20d394";

        ctx.font =
            "11px Arial";

        ctx.fillText(
            currentPrice.toFixed(2),
            width - 65,
            Math.max(
                15,
                priceY - 5
            )
        );
    }
}


/* ====================================
   MT5 LIVE DATA
==================================== */

async function updateMT5Data() {

    try {

        const response =
            await fetch("/api/mt5/status");

        const data =
            await response.json();

        if (!response.ok || !data.connected) {

            setMT5Disconnected(
                data.error || "MT5 connection failed."
            );

            return;
        }

        // MT5 connection
        document.getElementById(
            "mt5Status"
        ).textContent =
            "MT5 Connected";

        document.getElementById(
            "mt5StatusDetail"
        ).textContent =
            data.account.server;

        document.getElementById(
            "mt5Dot"
        ).style.background =
            "#20d394";


        // Account data
        const account =
            data.account;

        updatePositions(data.positions || []);

        updateTradingStatistics(data.statistics || {});

        updatePerformance(data.history || []);

        //updateRiskManagement(
        //    data.history || [],
        //    data.account || {}
        //);

        updateRecentTradeHistory(data.history || []);



        document.getElementById(
            "balance"
        ).textContent =
            formatMoney(
                account.balance,
                account.currency
            );

        document.getElementById(
            "equity"
        ).textContent =
            formatMoney(
                account.equity,
                account.currency
            );

        document.getElementById(
            "freeMargin"
        ).textContent =
            formatMoney(
                account.free_margin,
                account.currency
            );

        document.getElementById(
            "usedMargin"
        ).textContent =
            formatMoney(
                account.margin,
                account.currency
            );

        const floatingPL =
            Number(account.profit) || 0;

        const floatingPLElement =
            document.getElementById("floatingPL");

        floatingPLElement.textContent =
            formatMoney(
                floatingPL,
                account.currency
            );

        if (floatingPL > 0) {

            floatingPLElement.classList.remove("red");
            floatingPLElement.classList.add("green");

        }
        else if (floatingPL < 0) {

            floatingPLElement.classList.remove("green");
            floatingPLElement.classList.add("red");

        }
        else {

            floatingPLElement.classList.remove("green");
            floatingPLElement.classList.remove("red");

        }


        // XAUUSD
        if (data.market) {

            const bid =
                Number(data.market.bid);

            const ask =
                Number(data.market.ask);

            currentPrice =
                bid;

            // ====================================
            // MT5 M5 CANDLES
            // ====================================

            if (
                Array.isArray(data.market.candles) &&
                data.market.candles.length > 0
            ) {
                candles = data.market.candles;
            }

            priceHistory.shift();

            priceHistory.push(
                currentPrice
            );

            document.getElementById(
                "sellPrice"
            ).textContent =
                bid.toFixed(2);

            document.getElementById(
                "buyPrice"
            ).textContent =
                ask.toFixed(2);

            const positionGold =
                document.getElementById(
                    "positionGold"
                );

            if (positionGold) {

                positionGold.textContent =
                    bid.toFixed(2);

            }

            drawChart();
        }

    }

    catch (error) {

        console.error(
            "MT5 error:",
            error
        );

        setMT5Disconnected(
            "Unable to connect to MT5."
        );

    }
}


/* ====================================
   MONEY FORMAT
==================================== */

function formatMoney(
    value,
    currency = "USD"
) {

    return new Intl.NumberFormat(
        "en-US",
        {
            style: "currency",
            currency: currency,
            minimumFractionDigits: 2
        }
    ).format(
        Number(value) || 0
    );

}

/* ====================================
   TRADING STATISTICS
==================================== */

function updateTradingStatistics(statistics) {

    const totalTrades =
        document.getElementById("totalTrades");

    const winningTrades =
        document.getElementById("winningTrades");

    const losingTrades =
        document.getElementById("losingTrades");

    const winRate =
        document.getElementById("winRate");

    const profitFactor =
        document.getElementById("profitFactor");

    const maxDrawdown =
        document.getElementById("maxDrawdown");


    if (totalTrades) {

        totalTrades.textContent =
            statistics.total_trades ?? 0;

    }


    if (winningTrades) {

        winningTrades.textContent =
            statistics.winning_trades ?? 0;

    }


    if (losingTrades) {

        losingTrades.textContent =
            statistics.losing_trades ?? 0;

    }


    if (winRate) {

        winRate.textContent =
            `${Number(statistics.win_rate ?? 0).toFixed(1)}%`;

    }


    if (profitFactor) {

        profitFactor.textContent =
            Number(statistics.profit_factor ?? 0).toFixed(2);

    }


    if (maxDrawdown) {

        maxDrawdown.textContent =
            `${Number(statistics.max_drawdown ?? 0).toFixed(1)}%`;

    }

}


/* ====================================
   MT5 DISCONNECTED
==================================== */

function setMT5Disconnected(
    message
) {

    document.getElementById(
        "mt5Status"
    ).textContent =
        "MT5 Disconnected";

    document.getElementById(
        "mt5StatusDetail"
    ).textContent =
        message;

    document.getElementById(
        "mt5Dot"
    ).style.background =
        "#ff4d6d";

}


/* ====================================
   START MT5 DATA
==================================== */

updateMT5Data();

setInterval(
    updateMT5Data,
    2000
);


/* ====================================
   RESIZE
==================================== */


/* ====================================
   RESIZE
==================================== */

window.addEventListener(
    "resize",
    drawChart
);


drawChart();





function updatePositions(positions) {

    const body =
        document.getElementById("positionsBody");

    const count =
        document.getElementById("positionsCount");


    if (!body) {
        return;
    }


    if (!positions || positions.length === 0) {

        body.innerHTML = `
            <tr>
                <td colspan="11">
                    No open positions
                </td>
            </tr>
        `;

        if (count) {
            count.textContent = "0 active positions";
        }

        return;
    }


    if (count) {

        count.textContent =
            `${positions.length} active position${positions.length === 1 ? "" : "s"}`;

    }


    body.innerHTML = positions.map(position => {

        const profit =
            Number(position.profit) || 0;


        const profitClass =
            profit > 0
                ? "green"
                : profit < 0
                    ? "red"
                    : "";


        const directionClass =
            position.type === "BUY"
                ? "buy-tag"
                : "sell-tag";

        const openTime =
            Number(position.open_time) * 1000;

        const durationSeconds =
            Math.max(
                0,
                Math.floor(
                    (Date.now() - openTime) / 1000
                )
            );

        const hours =
            Math.floor(
                durationSeconds / 3600
            );

        const minutes =
            Math.floor(
                (durationSeconds % 3600) / 60
            );

        const seconds =
            durationSeconds % 60;

        let duration;

        if (hours > 0) {

            duration =
                `${hours}h ${minutes}m`;

        }
        else if (minutes > 0) {

            duration =
                `${minutes}m ${seconds}s`;

        }
        else {

            duration =
                `${seconds}s`;

        }


        return `

            <tr>

                <td>
                    #${position.ticket}
                </td>

                <td>
                    ${position.symbol}
                </td>

                <td>

                    <span class="${directionClass}">
                        ${position.type}
                    </span>

                </td>

                <td>
                    ${Number(position.volume).toFixed(2)}
                </td>

                <td>
                    ${Number(position.entry_price).toFixed(5)}
                </td>

                <td>
                    ${Number(position.current_price).toFixed(5)}
                </td>

                <td>
                    ${position.stop_loss > 0
                ? Number(position.stop_loss).toFixed(5)
                : "-"
            }
                </td>

                <td>
                    ${position.take_profit > 0
                ? Number(position.take_profit).toFixed(5)
                : "-"
            }
                </td>

                <td class="${profitClass}">
                    $${profit.toFixed(2)}
                </td>

                <td>
                    ${duration}
                </td>

                <td>

                    <button
                        class="close-btn"
                        data-ticket="${position.ticket}"
                    >
                        CLOSE
                    </button>

                </td>

            </tr>

        `;

    }).join("");

}


/* ====================================
   CLOSE SINGLE MT5 POSITION
==================================== */

document.addEventListener(
    "click",
    async (event) => {

        const button =
            event.target.closest(".close-btn");

        if (!button) {
            return;
        }

        const ticket =
            button.dataset.ticket;

        if (!ticket) {

            alert("Position ticket not found.");

            return;
        }

        const confirmed =
            confirm(
                `Close position #${ticket}?`
            );

        if (!confirmed) {
            return;
        }

        button.disabled = true;
        button.textContent = "CLOSING...";

        try {

            const response = await fetch(
                "/api/mt5/close",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({
                        ticket: ticket
                    })
                }
            );


            /*
             * Read as TEXT first.
             * This lets us see the real Node/Python
             * response instead of hiding it.
             */

            const raw =
                await response.text();

            console.log(
                "CLOSE RESPONSE:",
                response.status,
                raw
            );


            let data;

            try {

                data =
                    JSON.parse(raw);

            }
            catch (jsonError) {

                console.error(
                    "Server returned non-JSON:",
                    raw
                );

                throw new Error(
                    `Server returned invalid response: ${raw}`
                );
            }


            if (!response.ok || !data.success) {

                console.error(
                    "MT5 CLOSE FAILED:",
                    data
                );

                alert(
                    data.error ||
                    data.message ||
                    "MT5 could not close the position."
                );

                button.disabled = false;
                button.textContent = "CLOSE";

                return;
            }


            console.log(
                "MT5 CLOSE SUCCESS:",
                data
            );


            alert(
                `Position #${ticket} closed successfully.`
            );


            /*
             * Reload only after successful close.
             */
            window.location.reload();

        }

        catch (error) {

            console.error(
                "CLOSE REQUEST ERROR:",
                error
            );

            alert(
                error.message ||
                "Unable to contact the trading server."
            );

            button.disabled = false;
            button.textContent = "CLOSE";
        }

    }
);


/* ====================================
   CLOSE ALL MT5 POSITIONS
==================================== */

const closeAllButton =
    document.querySelector(".close-all");


if (closeAllButton) {

    closeAllButton.addEventListener(
        "click",
        async () => {

            const confirmed =
                confirm(
                    "Are you sure you want to close ALL open MT5 positions?"
                );

            if (!confirmed) {
                return;
            }


            closeAllButton.disabled = true;
            closeAllButton.textContent = "CLOSING...";


            try {

                const response = await fetch(
                    "/api/mt5/close-all",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type":
                                "application/json"
                        },

                        body: JSON.stringify({})
                    }
                );


                /*
                 * Read raw response first.
                 */
                const raw =
                    await response.text();


                console.log(
                    "CLOSE ALL RESPONSE:",
                    response.status,
                    raw
                );


                let data;

                try {

                    data =
                        JSON.parse(raw);

                }
                catch (jsonError) {

                    console.error(
                        "CLOSE ALL returned non-JSON:",
                        raw
                    );

                    throw new Error(
                        `Server returned invalid response: ${raw}`
                    );
                }


                console.log(
                    "CLOSE ALL RESULT:",
                    data
                );


                /*
                 * Some positions may close while
                 * another position fails.
                 */

                if (
                    data.closed &&
                    data.closed.length > 0
                ) {

                    let message =
                        `Closed ${data.closed.length} position${data.closed.length === 1 ? "" : "s"}.`;


                    if (
                        data.failed &&
                        data.failed.length > 0
                    ) {

                        message +=
                            `\nFailed: ${data.failed.length} position${data.failed.length === 1 ? "" : "s"}.`;

                    }


                    alert(message);


                    window.location.reload();

                    return;
                }


                if (
                    data.failed &&
                    data.failed.length > 0
                ) {

                    alert(
                        data.message ||
                        data.error ||
                        "No positions could be closed."
                    );

                    closeAllButton.disabled = false;
                    closeAllButton.textContent = "CLOSE ALL";

                    return;
                }


                alert(
                    data.message ||
                    "No open positions."
                );


                window.location.reload();

            }

            catch (error) {

                console.error(
                    "CLOSE ALL REQUEST ERROR:",
                    error
                );


                alert(
                    error.message ||
                    "Unable to contact the trading server."
                );


                closeAllButton.disabled = false;
                closeAllButton.textContent = "CLOSE ALL";
            }

        }
    );

}



/* =========================================
   MT5 BROKER CONNECTION FLOW
========================================= */

const mt5Modal = document.getElementById("mt5Modal");
const mt5ConnectButton = document.getElementById("mt5ConnectButton");
const mt5ModalClose = document.getElementById("mt5ModalClose");

const mt5Step1 = document.getElementById("mt5Step1");
const mt5Step2 = document.getElementById("mt5Step2");
const mt5Step3 = document.getElementById("mt5Step3");

const mt5BrokerSearch = document.getElementById("mt5BrokerSearch");
const mt5BrokerList = document.getElementById("mt5BrokerList");

const mt5SelectedBroker = document.getElementById("mt5SelectedBroker");
const mt5ServerList = document.getElementById("mt5ServerList");

const mt5FinalBroker = document.getElementById("mt5FinalBroker");
const mt5FinalServer = document.getElementById("mt5FinalServer");

const mt5BackToBroker = document.getElementById("mt5BackToBroker");
const mt5BackToServer = document.getElementById("mt5BackToServer");

let selectedMT5Broker = "";
let selectedMT5Server = "";
const mt5LoginForm = document.getElementById("mt5LoginForm");
const mt5LoginId = document.getElementById("mt5LoginId");
const mt5Password = document.getElementById("mt5Password");
const mt5LoginMessage = document.getElementById("mt5LoginMessage");
const mt5LoginSubmit = document.getElementById("mt5LoginSubmit");


/* =========================================
   BROKER SERVER DATA
========================================= */

const mt5BrokerServers = {

    "Blue Guardian": [
        "BlueGuardian-Server"
    ],

    "FundedNext": [
        "FundedNext-Server",
        "FundedNext-Demo"
    ],

    "XM Global": [
        "XMGlobal-MT5",
        "XMGlobal-Demo"
    ],

    "MetaQuotes": [
        "MetaQuotes-Demo",
        "MetaQuotes-Live"
    ],

    "Exness": [
        "Exness-MT5Real",
        "Exness-MT5Trial"
    ],

    "Pepperstone Group Limited": [
        "Pepperstone-Demo"
    ]

};


/* =========================================
   OPEN MODAL
========================================= */

if (mt5ConnectButton) {

    mt5ConnectButton.addEventListener("click", () => {

        mt5Modal.classList.add("active");
        mt5Modal.setAttribute("aria-hidden", "false");

        showMT5Step(1);

    });

}


/* =========================================
   CLOSE MODAL
========================================= */

function closeMT5Modal() {

    mt5Modal.classList.remove("active");
    mt5Modal.setAttribute("aria-hidden", "true");

}


if (mt5ModalClose) {

    mt5ModalClose.addEventListener("click", closeMT5Modal);

}


const mt5Backdrop = document.querySelector("[data-mt5-close]");

if (mt5Backdrop) {

    mt5Backdrop.addEventListener("click", closeMT5Modal);

}


/* =========================================
   CHANGE STEPS
========================================= */

function showMT5Step(step) {

    mt5Step1.classList.remove("active");
    mt5Step2.classList.remove("active");
    mt5Step3.classList.remove("active");

    if (step === 1) {

        mt5Step1.classList.add("active");

    }

    if (step === 2) {

        mt5Step2.classList.add("active");

    }

    if (step === 3) {

        mt5Step3.classList.add("active");

    }

}


/* =========================================
   SELECT BROKER
========================================= */

if (mt5BrokerList) {

    mt5BrokerList.addEventListener("click", (event) => {

        const brokerButton =
            event.target.closest(".mt5-broker-option");

        if (!brokerButton) {
            return;
        }

        selectedMT5Broker =
            brokerButton.dataset.broker;

        mt5SelectedBroker.textContent =
            "Broker: " + selectedMT5Broker;

        loadMT5Servers(selectedMT5Broker);

        showMT5Step(2);

    });

}


/* =========================================
   LOAD SERVERS
========================================= */

function loadMT5Servers(broker) {

    mt5ServerList.innerHTML = "";

    const servers =
        mt5BrokerServers[broker] || [];

    servers.forEach((server) => {

        const button =
            document.createElement("button");

        button.type = "button";

        button.className =
            "mt5-server-option";

        button.dataset.server =
            server;

        button.innerHTML = `
            <span class="mt5-server-info">
                <strong>${server}</strong>
                <small>MetaTrader 5 Server</small>
            </span>

            <span>›</span>
        `;

        mt5ServerList.appendChild(button);

    });

}


/* =========================================
   SELECT SERVER
========================================= */

if (mt5ServerList) {

    mt5ServerList.addEventListener("click", (event) => {

        const serverButton =
            event.target.closest(".mt5-server-option");

        if (!serverButton) {
            return;
        }

        selectedMT5Server =
            serverButton.dataset.server;

        mt5FinalBroker.textContent =
            selectedMT5Broker;

        mt5FinalServer.textContent =
            selectedMT5Server;

        showMT5Step(3);

    });

}


/* =========================================
   BACK TO BROKER
========================================= */

if (mt5BackToBroker) {

    mt5BackToBroker.addEventListener("click", () => {

        showMT5Step(1);

    });

}


/* =========================================
   BACK TO SERVER
========================================= */

if (mt5BackToServer) {

    mt5BackToServer.addEventListener("click", () => {

        showMT5Step(2);

    });

}


/* =========================================
   BROKER SEARCH
========================================= */

if (mt5BrokerSearch) {

    mt5BrokerSearch.addEventListener("input", () => {

        const search =
            mt5BrokerSearch.value
                .trim()
                .toLowerCase();

        const brokers =
            mt5BrokerList.querySelectorAll(
                ".mt5-broker-option"
            );

        brokers.forEach((broker) => {

            const name =
                broker.dataset.broker
                    .toLowerCase();

            if (name.includes(search)) {

                broker.style.display = "flex";

            } else {

                broker.style.display = "none";

            }

        });

    });

}


// =========================================
// MT5 LOGIN
// =========================================

if (mt5LoginForm) {

    mt5LoginForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const login = mt5LoginId.value.trim();
        const password = mt5Password.value;

        if (!login || !password) {

            mt5LoginMessage.textContent =
                "Please enter your MT5 login ID and password.";

            return;
        }

        if (!selectedMT5Server) {

            mt5LoginMessage.textContent =
                "Please select an MT5 server first.";

            return;
        }

        mt5LoginSubmit.disabled = true;

        mt5LoginMessage.textContent =
            "Connecting to MT5...";

        try {

            const response = await fetch("/api/mt5/connect", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    broker: selectedMT5Broker,
                    login: login,
                    password: password,
                    server: selectedMT5Server
                })

            });

            const data = await response.json();

            if (!response.ok || !data.success) {

                mt5LoginMessage.textContent =
                    data.error || "MT5 connection failed.";

                return;
            }

            mt5LoginMessage.textContent =
                "MT5 connected successfully.";

            mt5Password.value = "";

            await updateMT5Data();

            setTimeout(() => {

                mt5Modal.classList.remove("active");
                mt5Modal.setAttribute("aria-hidden", "true");

            }, 700);

        } catch (error) {

            console.error("MT5 connection error:", error);

            mt5LoginMessage.textContent =
                "Could not connect to the MT5 server.";

        } finally {

            mt5LoginSubmit.disabled = false;

        }

    });

}


/* =========================================
   MOBILE SIDEBAR
========================================= */

const mobileNavToggle =
    document.getElementById("mobileNavToggle");

const mobileNavOverlay =
    document.querySelector(".mobile-nav-overlay");

const mobileNavItems =
    document.querySelectorAll(".sidebar .nav");


/* Close mobile menu */
function closeMobileNav() {

    if (mobileNavToggle) {
        mobileNavToggle.checked = false;
    }

}


/* Close menu when a navigation item is clicked */
mobileNavItems.forEach((navItem) => {

    navItem.addEventListener("click", () => {

        closeMobileNav();

    });

});


/* Close menu when overlay is clicked */
if (mobileNavOverlay) {

    mobileNavOverlay.addEventListener("click", () => {

        closeMobileNav();

    });

}


/* Close menu with ESC */
document.addEventListener("keydown", (event) => {

    if (event.key === "Escape") {

        closeMobileNav();

    }

});


/* ====================================
   LIVE PERFORMANCE
==================================== */

function updatePerformance(history) {

    const trades =
        Array.isArray(history)
            ? history
            : [];

    const profits =
        trades
            .map(t => Number(t.pnl || 0))
            .filter(p => p > 0);

    const losses =
        trades
            .map(t => Number(t.pnl || 0))
            .filter(p => p < 0);

    const totalProfit =
        profits.reduce(
            (sum, value) => sum + value,
            0
        );

    const totalLoss =
        losses.reduce(
            (sum, value) => sum + value,
            0
        );

    const netProfit =
        totalProfit + totalLoss;

    const averageWin =
        profits.length
            ? totalProfit / profits.length
            : 0;

    const averageLoss =
        losses.length
            ? totalLoss / losses.length
            : 0;

    const bestTrade =
        profits.length
            ? Math.max(...profits)
            : 0;


    const totalProfitEl =
        document.getElementById(
            "totalProfit"
        );

    const totalLossEl =
        document.getElementById(
            "totalLoss"
        );

    const netProfitEl =
        document.getElementById(
            "netProfit"
        );

    const averageWinEl =
        document.getElementById(
            "averageWin"
        );

    const averageLossEl =
        document.getElementById(
            "averageLoss"
        );

    const bestTradeEl =
        document.getElementById(
            "bestTrade"
        );


    if (totalProfitEl) {

        totalProfitEl.textContent =
            formatMoney(totalProfit);

    }


    if (totalLossEl) {

        totalLossEl.textContent =
            formatMoney(totalLoss);

    }


    if (netProfitEl) {

        netProfitEl.textContent =
            formatMoney(netProfit);

    }


    if (averageWinEl) {

        averageWinEl.textContent =
            formatMoney(averageWin);

    }


    if (averageLossEl) {

        averageLossEl.textContent =
            formatMoney(averageLoss);

    }


    if (bestTradeEl) {

        bestTradeEl.textContent =
            formatMoney(bestTrade);

    }

}

/* ====================================
   LIVE RECENT TRADE HISTORY
==================================== */

function updateRecentTradeHistory(history) {

    const body =
        document.getElementById(
            "recentTradesBody"
        );

    if (!body) {
        return;
    }


    const trades =
        Array.isArray(history)
            ? history.slice(0, 5)
            : [];


    if (trades.length === 0) {

        body.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center;">
                    No completed trades
                </td>
            </tr>
        `;

        return;
    }


    body.innerHTML =
        trades.map(trade => {

            const pnl =
                Number(trade.pnl || 0);

            const pnlClass =
                pnl > 0
                    ? "green"
                    : pnl < 0
                        ? "red"
                        : "";


            const resultClass =
                pnl > 0
                    ? "green"
                    : pnl < 0
                        ? "red"
                        : "";


            const directionClass =
                trade.direction === "BUY"
                    ? "buy-tag"
                    : "sell-tag";


            return `
                <tr>

                    <td>
                        ${trade.date || "-"}
                    </td>

                    <td>
                        #${trade.ticket || "-"}
                    </td>

                    <td>
                        ${trade.symbol || "-"}
                    </td>

                    <td>
                        <span class="${directionClass}">
                            ${trade.direction || "-"}
                        </span>
                    </td>

                    <td>
                        ${Number(trade.entry || 0).toFixed(5)}
                    </td>

                    <td>
                        ${Number(trade.exit || 0).toFixed(5)}
                    </td>

                    <td>
                        ${Number(trade.lot || 0).toFixed(2)}
                    </td>

                    <td class="${pnlClass}">
                        ${pnl >= 0 ? "+" : ""}
                        $${pnl.toFixed(2)}
                    </td>

                    <td class="${resultClass}">
                        ${trade.result || "-"}
                    </td>

                </tr>
            `;

        }).join("");
}


function updateRiskManagement(history, account) {

    const trades = Array.isArray(history)
        ? history
        : [];

    const today = new Date()
        .toISOString()
        .slice(0, 10);

    const todayTrades = trades.filter(trade => {
        return trade.date === today;
    });

    const tradesToday =
        document.getElementById("tradesToday");

    if (tradesToday) {
        tradesToday.textContent =
            todayTrades.length;
    }

    const riskPerTrade =
        document.getElementById("riskPerTrade");

    if (riskPerTrade) {
        riskPerTrade.textContent = "1.0%";
    }

    const maxDailyLoss =
        document.getElementById("maxDailyLoss");

    if (maxDailyLoss) {
        maxDailyLoss.textContent = "5%";
    }

    const maxPositions =
        document.getElementById("maxPositions");

    if (maxPositions) {
        maxPositions.textContent = "3";
    }

    const maxLot =
        document.getElementById("maxLot");

    if (maxLot) {
        maxLot.textContent = "1.00";
    }
}