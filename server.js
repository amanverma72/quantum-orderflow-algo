const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const path = require("path");
const { execFile, spawn } = require("child_process");
const mt5Brokers = require("./mt5_brokers");

require("dotenv").config();

const app = express();
app.use(express.json());
app.use(cookieParser());

const PORT = process.env.PORT || 3000;

// One MT5 session is shared by every dashboard page.
let mt5Session = null;
let mt5Cache = { data: null, fetchedAt: 0, loading: false };
const MT5_CACHE_MS = 1000;

function runMt5(command = "status", args = [], payload = null) {
    return new Promise((resolve, reject) => {
        if (!mt5Session) return reject(new Error("MT5 is not connected. Connect MT5 from the Dashboard first."));
        const python = spawn(process.env.PYTHON_PATH || "python", [path.join(__dirname, "mt5_bridge.py"), command, ...args], {stdio:["pipe","pipe","pipe"]});
        let stdout="", stderr="";
        python.stdout.on("data", d => stdout += d.toString());
        python.stderr.on("data", d => stderr += d.toString());
        python.on("error", reject);
        python.on("close", code => {
            if (code !== 0) return reject(new Error(stderr || `MT5 bridge exited with code ${code}`));
            try { resolve(JSON.parse(stdout.trim())); }
            catch { reject(new Error("Invalid response from MT5 bridge.")); }
        });
        python.stdin.write(JSON.stringify(payload ? {...mt5Session, ...payload} : mt5Session));
        python.stdin.end();
    });
}

async function refreshMt5Cache(force=false) {
    const now=Date.now();
    if (!force && mt5Cache.data && now-mt5Cache.fetchedAt<MT5_CACHE_MS) return mt5Cache.data;
    if (mt5Cache.loading) return mt5Cache.data || {success:false,connected:false,error:"Refreshing MT5 data..."};
    mt5Cache.loading=true;
    try {
        const data=await runMt5("status");
        mt5Cache={data,fetchedAt:Date.now(),loading:false};
        if (data?.success && data?.connected) {
            await processTelegramMt5Data(data);
        }
        return data;
    } catch(e) {
        const data={success:false,connected:false,error:e.message};
        mt5Cache={data,fetchedAt:Date.now(),loading:false};
        telegramState.lastPollAt = Date.now();
        telegramState.lastPollError = e.message;
        return data;
    }
}


/* ==============================
   TELEGRAM ALERT ENGINE
============================== */

const telegramState = {
    accountKey: null,
    initialized: false,
    connected: false,
    positions: new Map(),
    history: new Set(),
    closedDeals: new Set(),
    lastClosedDealTimeMsc: 0,
    lastClosedDealTicket: 0,
    lastPollAt: 0,
    lastDataClosedDeals: 0,
    lastDataHistory: 0,
    lastPollError: null,
    updateOffset: 0,
    polling: false
};

const pendingTelegramSignals = new Map();

function telegramConfigured() {
    return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

async function sendTelegram(text, extra = {}) {
    if (!telegramConfigured()) return { ok: false, skipped: true };

    try {
        const response = await fetch(
            `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    chat_id: process.env.TELEGRAM_CHAT_ID,
                    text,
                    ...extra
                })
            }
        );

        const data = await response.json();
        if (!data.ok) console.error("Telegram send failed:", data);
        return data;
    } catch (error) {
        console.error("Telegram error:", error.message);
        return { ok: false, error: error.message };
    }
}

function telegramAccountKey(data) {
    return `${data?.account?.login || ""}|${data?.account?.server || data?.connection?.server || ""}`;
}

function positionSnapshot(position) {
    return {
        ticket: Number(position.ticket),
        symbol: position.symbol,
        type: position.type,
        volume: Number(position.volume || 0),
        entry_price: Number(position.entry_price || 0),
        stop_loss: Number(position.stop_loss || 0),
        take_profit: Number(position.take_profit || 0)
    };
}

function historyKey(item) {
    return String(item?.position_id || item?.ticket || "") + "|" + String(item?.time || "");
}

function closedDealKey(item) {
    const ticket = Number(
        item?.deal_ticket ||
        item?.ticket ||
        item?.order_ticket ||
        0
    );
    const timeMsc = Number(
        item?.time_msc ||
        (Number(item?.time || 0) * 1000) ||
        0
    );
    const positionId = Number(item?.position_id || 0);
    return `${ticket}|${positionId}|${timeMsc}`;
}

function closedDealWatermark(item) {
    return {
        timeMsc: Number(
            item?.time_msc ||
            (Number(item?.time || 0) * 1000) ||
            0
        ),
        ticket: Number(
            item?.deal_ticket ||
            item?.ticket ||
            item?.order_ticket ||
            0
        )
    };
}

function isNewerClosedDeal(item, state) {
    const current = closedDealWatermark(item);
    if (!current.timeMsc && !current.ticket) return false;

    return (
        current.timeMsc > state.lastClosedDealTimeMsc ||
        (
            current.timeMsc === state.lastClosedDealTimeMsc &&
            current.ticket > state.lastClosedDealTicket
        )
    );
}

function advanceClosedDealWatermark(item, state) {
    const current = closedDealWatermark(item);
    if (
        current.timeMsc > state.lastClosedDealTimeMsc ||
        (
            current.timeMsc === state.lastClosedDealTimeMsc &&
            current.ticket > state.lastClosedDealTicket
        )
    ) {
        state.lastClosedDealTimeMsc = current.timeMsc;
        state.lastClosedDealTicket = current.ticket;
    }
}

function formatTradeOpened(p, account) {
    return [
        "🚀 TRADE EXECUTED",
        "",
        `Account: ${account?.login || "-"}`,
        `Broker: ${account?.company || "-"}`,
        `Server: ${account?.server || "-"}`,
        `Symbol: ${p.symbol}`,
        `Direction: ${p.type}`,
        `Lot: ${Number(p.volume || 0).toFixed(2)}`,
        `Entry: ${p.entry_price}`,
        `SL: ${p.stop_loss || "—"}`,
        `TP: ${p.take_profit || "—"}`,
        `Ticket: #${p.ticket}`
    ].join("\n");
}

function formatTradeClosed(item, account) {
    const pnl = Number(item?.pnl || 0);
    const reasonCode = Number(item?.reason_code);
    const reasonText = String(item?.reason || "").toLowerCase();

    let title = "✅ TRADE CLOSED";

    if (
        reasonCode === 4 ||
        reasonText.includes("stop loss") ||
        reasonText.includes("sl")
    ) {
        title = "🛑 STOP LOSS";
    } else if (
        reasonCode === 5 ||
        reasonText.includes("take profit") ||
        reasonText.includes("tp")
    ) {
        title = "🎯 TAKE PROFIT";
    }

    return [
        title,
        "",
        `Account: ${account?.login || "-"}`,
        `Broker: ${account?.company || "-"}`,
        `Server: ${account?.server || "-"}`,
        `Symbol: ${item?.symbol || "-"}`,
        `Direction: ${item?.direction || "-"}`,
        `Entry: ${item?.entry || "—"}`,
        `Exit: ${item?.exit || "—"}`,
        `Lot: ${Number(item?.close_volume || item?.lot || 0).toFixed(2)}`,
        `P/L: ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}`,
        `Result: ${item?.result || "-"}`,
        `Reason: ${item?.reason || "Closed"}`,
        `Deal: #${item?.deal_ticket || item?.ticket || "-"}`,
        `Position: #${item?.position_id || "-"}`
    ].join("\n");
}

async function processTelegramMt5Data(data) {
    if (!data?.success || !data?.connected || !data?.account) return;

    const key = telegramAccountKey(data);
    const accountChanged = telegramState.accountKey !== key;

    if (accountChanged) {
        telegramState.accountKey = key;
        telegramState.initialized = false;
        telegramState.positions.clear();
        telegramState.history.clear();
        telegramState.closedDeals.clear();
        telegramState.lastClosedDealTimeMsc = 0;
        telegramState.lastClosedDealTicket = 0;
    }

    const currentPositions = Array.isArray(data.positions) ? data.positions : [];
    const currentHistory = Array.isArray(data.history) ? data.history : [];
    const currentClosedDeals = Array.isArray(data.closed_deals)
        ? data.closed_deals
        : [];

    telegramState.lastPollAt = Date.now();
    telegramState.lastDataClosedDeals = currentClosedDeals.length;
    telegramState.lastDataHistory = currentHistory.length;
    telegramState.lastPollError = null;

    if (!telegramState.initialized) {
        for (const p of currentPositions) {
            telegramState.positions.set(String(p.ticket), positionSnapshot(p));
        }

        for (const item of currentHistory) {
            telegramState.history.add(historyKey(item));
        }

        // Establish a watermark from the newest exit deal currently in
        // MT5 history. Existing historical trades are not alerts.
        const baselineDeals = [...currentClosedDeals].sort((a, b) => {
            const aa = closedDealWatermark(a);
            const bb = closedDealWatermark(b);
            return aa.timeMsc - bb.timeMsc || aa.ticket - bb.ticket;
        });

        for (const item of baselineDeals) {
            telegramState.closedDeals.add(closedDealKey(item));
            advanceClosedDealWatermark(item, telegramState);
        }

        telegramState.initialized = true;

        if (!telegramState.connected || accountChanged) {
            await sendTelegram([
                "🟢 MT5 CONNECTED",
                "",
                `Account: ${data.account.login}`,
                `Broker: ${data.account.company}`,
                `Server: ${data.account.server}`,
                `Balance: $${Number(data.account.balance || 0).toFixed(2)}`,
                `Equity: $${Number(data.account.equity || 0).toFixed(2)}`
            ].join("\n"));
        }

        telegramState.connected = true;
        return;
    }

    const previousTickets = new Set(telegramState.positions.keys());
    const currentTickets = new Set();

    for (const p of currentPositions) {
        const ticket = String(p.ticket);
        currentTickets.add(ticket);

        if (!previousTickets.has(ticket)) {
            await sendTelegram(formatTradeOpened(p, data.account));
        }

        telegramState.positions.set(ticket, positionSnapshot(p));
    }

    for (const ticket of previousTickets) {
        if (!currentTickets.has(ticket)) {
            // The position disappeared from positions_get(). Do not rely
            // only on the global history snapshot: immediately ask MT5
            // for the exit deals belonging to THIS exact position. This
            // catches manual closes and dashboard closes even when the
            // global history cache has not refreshed yet.
            try {
                const closed = await runMt5("closed-deals-for-position", [ticket]);
                const deals = Array.isArray(closed?.deals) ? closed.deals : [];

                deals.sort((a, b) => {
                    const aa = closedDealWatermark(a);
                    const bb = closedDealWatermark(b);
                    return aa.timeMsc - bb.timeMsc || aa.ticket - bb.ticket;
                });

                for (const item of deals) {
                    const keyDeal = closedDealKey(item);
                    if (!keyDeal || telegramState.closedDeals.has(keyDeal)) continue;

                    const result = await sendTelegram(formatTradeClosed(item, data.account));
                    if (!result?.ok) {
                        console.error("Telegram position-close alert failed; will retry:", result);
                        break;
                    }

                    telegramState.closedDeals.add(keyDeal);
                    advanceClosedDealWatermark(item, telegramState);
                }
            } catch (error) {
                console.error(`Closed-position lookup failed for ${ticket}:`, error.message);
            }

            telegramState.positions.delete(ticket);
        }
    }

    // Detect NEW MT5 exit deals directly. This is the authoritative
    // close-event path and does not depend on positions_get().
    const newClosedDeals = [...currentClosedDeals]
        .filter(item => isNewerClosedDeal(item, telegramState))
        .sort((a, b) => {
            const aa = closedDealWatermark(a);
            const bb = closedDealWatermark(b);
            return aa.timeMsc - bb.timeMsc || aa.ticket - bb.ticket;
        });

    for (const item of newClosedDeals) {
        const keyDeal = closedDealKey(item);
        if (!keyDeal) continue;

        if (!telegramState.closedDeals.has(keyDeal)) {
            const result = await sendTelegram(formatTradeClosed(item, data.account));

            if (!result?.ok) {
                console.error("Telegram close alert failed; will retry:", result);
                break;
            }

            telegramState.closedDeals.add(keyDeal);
        }

        advanceClosedDealWatermark(item, telegramState);
    }

    if (telegramState.closedDeals.size > 2000) {
        telegramState.closedDeals = new Set(
            currentClosedDeals
                .slice(0, 1000)
                .map(item => closedDealKey(item))
                .filter(Boolean)
        );
    }

    telegramState.connected = true;
}

async function pollTelegramCallbacks() {
    if (!telegramConfigured() || telegramState.polling) return;

    telegramState.polling = true;

    try {
        const url =
            `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getUpdates` +
            `?timeout=1&offset=${telegramState.updateOffset}`;

        const response = await fetch(url);
        const data = await response.json();

        if (!data.ok || !Array.isArray(data.result)) return;

        for (const update of data.result) {
            telegramState.updateOffset = Number(update.update_id) + 1;

            const callback = update.callback_query;
            if (!callback?.data) continue;

            const [action, signalId] = String(callback.data).split(":");
            const signal = pendingTelegramSignals.get(signalId);

            if (!signal) continue;

            if (action === "ignore") {
                pendingTelegramSignals.delete(signalId);

                await sendTelegram(
                    `❌ SIGNAL IGNORED\n\n${signal.symbol} · ${signal.timeframe} · ${signal.setup} · ${signal.direction}`
                );
                continue;
            }

            if (action === "execute") {
                if (!mt5Session) {
                    await sendTelegram("🔴 EXECUTION FAILED\n\nMT5 is not connected.");
                    continue;
                }

                const result = await runMt5("open", [], {
                    symbol: signal.symbol,
                    direction: signal.direction,
                    volume: signal.volume,
                    sl: signal.sl,
                    tp: signal.tp,
                    comment: `QOA ${signal.setup} ${signal.timeframe}`
                });

                if (result.success) {
                    pendingTelegramSignals.delete(signalId);

                    await sendTelegram([
                        "🚀 TRADE EXECUTED",
                        "",
                        `Symbol: ${signal.symbol}`,
                        `Timeframe: ${signal.timeframe}`,
                        `Setup: ${signal.setup}`,
                        `Direction: ${signal.direction}`,
                        `Lot: ${signal.volume}`,
                        `Entry: ${result.entry}`,
                        `SL: ${result.sl || "—"}`,
                        `TP: ${result.tp || "—"}`,
                        `Ticket: #${result.ticket || "—"}`
                    ].join("\n"));

                    await refreshMt5Cache(true);
                } else {
                    await sendTelegram(
                        `🔴 EXECUTION FAILED\n\n${result.error || "MT5 rejected the order."}`
                    );
                }
            }
        }
    } catch (error) {
        console.error("Telegram polling error:", error.message);
    } finally {
        telegramState.polling = false;
    }
}

async function monitorMt5AndTelegram() {
    if (!mt5Session) return;

    const data = await refreshMt5Cache(true);

    if (!data?.success || !data?.connected) {
        if (telegramState.connected) {
            await sendTelegram([
                "🔴 MT5 DISCONNECTED",
                "",
                `Account: ${mt5Session.login}`,
                `Server: ${mt5Session.server}`
            ].join("\n"));
            telegramState.connected = false;
            telegramState.initialized = false;
        }
    }
}

setInterval(() => {
    monitorMt5AndTelegram().catch(() => {});
    pollTelegramCallbacks().catch(() => {});
}, 1000);

/* ==============================
   MT5 CONNECTION
============================== */

app.get("/api/mt5/brokers", (req, res) => {
    res.json({
        success: true,
        brokers: mt5Brokers
    });
});


app.post("/api/mt5/connect", async (req,res) => {
    const {login,password,server,broker}=req.body||{};
    if(!login||!password||!server) return res.status(400).json({success:false,connected:false,error:"MT5 login, password and server are required."});
    const previous=mt5Session;
    mt5Session={login:String(login).trim(),password:String(password),server:String(server).trim(),broker:String(broker||"").trim()};
    try {
        const data=await runMt5("status");
        if(!data.success) throw new Error(data.error||"MT5 connection failed.");
        mt5Cache={data,fetchedAt:Date.now(),loading:false};
        if (data?.success && data?.connected) {
            await processTelegramMt5Data(data);
        }
        res.json(data);
    } catch(e) {
        mt5Session=previous;
        res.status(400).json({success:false,connected:false,error:e.message});
    }
});

app.get("/api/mt5/status", async (req,res) => {
    if(!mt5Session) return res.json({success:false,connected:false,error:"MT5 is not connected. Connect MT5 from the Dashboard first."});
    const data=await refreshMt5Cache();
    res.status(data.success?200:503).json(data);
});

app.get("/api/mt5/connection", (req,res) => res.json({connected:Boolean(mt5Session),account:mt5Cache.data?.account||null,terminal:mt5Cache.data?.terminal||null,error:mt5Cache.data?.error||null}));

/* ==============================
   MT5 CLOSED HISTORY
============================== */
app.get("/api/mt5/history", async (req,res) => {
    if(!mt5Session) return res.json({success:false,history:[],statistics:{},error:"MT5 is not connected."});
    const data=await refreshMt5Cache(false);
    res.status(data.success?200:503).json({success:Boolean(data.success),history:data.history||[],statistics:data.statistics||{},error:data.error||null});
});

/* ==============================
   CLOSE SINGLE MT5 POSITION
============================== */

app.post("/api/mt5/close", async (req,res) => {
    const ticket=req.body?.ticket;
    if(!ticket) return res.status(400).json({success:false,error:"Position ticket is required."});
    try { const data=await runMt5("close",[String(ticket)]); if(data.success) await refreshMt5Cache(true); res.status(data.success?200:400).json(data); }
    catch(e){ res.status(500).json({success:false,error:e.message}); }
});

app.post("/api/mt5/close-all", async (req,res) => {
    try { const data=await runMt5("close-all"); if(data.success) await refreshMt5Cache(true); res.status(data.success?200:400).json(data); }
    catch(e){ res.status(500).json({success:false,error:e.message}); }
});

/* ==============================
   MIDDLEWARE
============================== */


app.use(
    express.static(
        path.join(__dirname, "public")
    )
);


/* ==============================
   MONGODB CONNECTION
============================== */

mongoose
    .connect(process.env.MONGODB_URI)
    .then(() => {

        console.log(
            "MongoDB connected successfully"
        );

    })
    .catch((error) => {

        console.error(
            "MongoDB connection failed:",
            error.message
        );

    });


/* ==============================
   USER SCHEMA
============================== */

const userSchema =
    new mongoose.Schema({

        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        password: {
            type: String,
            required: true
        },

        createdAt: {
            type: Date,
            default: Date.now
        }

    });


const User =
    mongoose.model(
        "User",
        userSchema
    );


/* ==============================
   TRADING SETTINGS
============================== */
const tradingSettingsSchema=new mongoose.Schema({
    userId:{type:mongoose.Schema.Types.ObjectId,ref:"User",unique:true,required:true},
    tradingSymbols:{type:String,default:"XAUUSD, EURUSD, GBPUSD"},
    tradingSession:{type:String,default:"London + New York"},
    riskPerTrade:{type:Number,default:1},
    stopLossPips:{type:Number,default:40},
    takeProfitPips:{type:Number,default:120},
    autoTrading:{type:Boolean,default:false},
    automaticSlTp:{type:Boolean,default:true},
    trailingStop:{type:Boolean,default:false},
    breakEven:{type:Boolean,default:false},
    notifications:{type:Boolean,default:true},
    updatedAt:{type:Date,default:Date.now}
});
const TradingSettings=mongoose.model("TradingSettings",tradingSettingsSchema);

function requireAuth(req,res,next){
    try{
        const token=req.cookies?.token;
        if(!token) return res.status(401).json({success:false,error:"Not authenticated."});
        req.user=jwt.verify(token,process.env.JWT_SECRET); next();
    }catch(e){return res.status(401).json({success:false,error:"Not authenticated."});}
}

app.get("/api/trading/settings",requireAuth,async(req,res)=>{
    try{
        let settings=await TradingSettings.findOne({userId:req.user.id}).lean();
        if(!settings) settings=(await TradingSettings.create({userId:req.user.id})).toObject();
        const mt5=await refreshMt5Cache();
        res.json({success:true,settings,mt5Connected:Boolean(mt5?.connected),mt5AlgoTradingAllowed:Boolean(mt5?.terminal?.trade_allowed)});
    }catch(e){res.status(500).json({success:false,error:e.message});}
});

app.post("/api/trading/settings",requireAuth,async(req,res)=>{
    try{
        const allowed=["tradingSymbols","tradingSession","riskPerTrade","stopLossPips","takeProfitPips","autoTrading","automaticSlTp","trailingStop","breakEven","notifications"];
        const patch={}; for(const key of allowed) if(req.body[key]!==undefined) patch[key]=req.body[key];
        if(patch.riskPerTrade!==undefined) patch.riskPerTrade=Math.max(.01,Number(patch.riskPerTrade));
        if(patch.stopLossPips!==undefined) patch.stopLossPips=Math.max(1,Number(patch.stopLossPips));
        if(patch.takeProfitPips!==undefined) patch.takeProfitPips=Math.max(1,Number(patch.takeProfitPips));
        const mt5=await refreshMt5Cache(true);
        if(patch.autoTrading===true && !mt5?.terminal?.trade_allowed) return res.status(400).json({success:false,error:"MT5 Algo Trading is disabled. Enable Algo Trading in MT5 first."});
        patch.updatedAt=new Date();
        const settings=await TradingSettings.findOneAndUpdate({userId:req.user.id},{$set:patch,$setOnInsert:{userId:req.user.id}},{new:true,upsert:true,setDefaultsOnInsert:true}).lean();
        res.json({success:true,settings,mt5AlgoTradingAllowed:Boolean(mt5?.terminal?.trade_allowed)});
    }catch(e){res.status(500).json({success:false,error:e.message});}
});


/* ==============================
   JWT TOKEN
============================== */

function createToken(user) {

    return jwt.sign(

        {
            id: user._id.toString(),

            email: user.email

        },

        process.env.JWT_SECRET,

        {
            expiresIn: "7d"
        }

    );

}


/* ==============================
   HOME PAGE
============================== */

app.get("/", (req, res) => {

    res.sendFile(
        path.join(
            __dirname,
            "public",
            "index.html"
        )
    );

});


/* ==============================
   SIGN UP
============================== */

app.post(
    "/api/signup",
    async (req, res) => {

        try {

            const {
                name,
                email,
                password
            } = req.body;


            if (
                !name ||
                !email ||
                !password
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            "Please fill in all fields."

                    });

            }


            if (password.length < 6) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            "Password must contain at least 6 characters."

                    });

            }


            const cleanEmail =
                email.toLowerCase().trim();


            const existingUser =
                await User.findOne({

                    email: cleanEmail

                });


            if (existingUser) {

                return res
                    .status(409)
                    .json({

                        success: false,

                        message:
                            "This email is already registered."

                    });

            }


            const hashedPassword =
                await bcrypt.hash(
                    password,
                    12
                );


            const user =
                await User.create({

                    name: name.trim(),

                    email: cleanEmail,

                    password:
                        hashedPassword

                });


            const token =
                createToken(user);


            res.cookie(
                "token",
                token,
                {

                    httpOnly: true,

                    sameSite: "lax",

                    secure: false,

                    maxAge:
                        7 *
                        24 *
                        60 *
                        60 *
                        1000

                }
            );


            res.json({

                success: true,

                message:
                    "Account created successfully."

            });

        }

        catch (error) {

            console.error(
                "Signup error:",
                error
            );


            res
                .status(500)
                .json({

                    success: false,

                    message:
                        "Could not create your account."

                });

        }

    }
);


/* ==============================
   LOGIN
============================== */

app.post(
    "/api/login",
    async (req, res) => {

        try {

            const {
                email,
                password
            } = req.body;


            if (
                !email ||
                !password
            ) {

                return res
                    .status(400)
                    .json({

                        success: false,

                        message:
                            "Email and password are required."

                    });

            }


            const cleanEmail =
                email.toLowerCase().trim();


            const user =
                await User.findOne({

                    email: cleanEmail

                });


            if (!user) {

                return res
                    .status(401)
                    .json({

                        success: false,

                        message:
                            "Invalid email or password."

                    });

            }


            const validPassword =
                await bcrypt.compare(
                    password,
                    user.password
                );


            if (!validPassword) {

                return res
                    .status(401)
                    .json({

                        success: false,

                        message:
                            "Invalid email or password."

                    });

            }


            const token =
                createToken(user);


            res.cookie(
                "token",
                token,
                {

                    httpOnly: true,

                    sameSite: "lax",

                    secure: false,

                    maxAge:
                        7 *
                        24 *
                        60 *
                        60 *
                        1000

                }
            );


            res.json({

                success: true,

                message:
                    "Login successful."

            });

        }

        catch (error) {

            console.error(
                "Login error:",
                error
            );


            res
                .status(500)
                .json({

                    success: false,

                    message:
                        "Something went wrong during login."

                });

        }

    }
);


/* ==============================
   CHECK CURRENT USER
============================== */

app.get(
    "/api/me",
    async (req, res) => {

        try {

            const token =
                req.cookies.token;


            if (!token) {

                return res
                    .status(401)
                    .json({

                        loggedIn: false

                    });

            }


            const decoded =
                jwt.verify(
                    token,
                    process.env.JWT_SECRET
                );


            const user =
                await User
                    .findById(
                        decoded.id
                    )
                    .select("-password");


            if (!user) {

                return res
                    .status(401)
                    .json({

                        loggedIn: false

                    });

            }


            res.json({

                loggedIn: true,

                user: {

                    name: user.name,

                    email: user.email

                }

            });

        }

        catch (error) {

            res
                .status(401)
                .json({

                    loggedIn: false

                });

        }

    }
);


/* ==============================
   LOGOUT
============================== */

app.post(
    "/api/logout",
    (req, res) => {

        res.clearCookie("token");

        res.json({

            success: true,

            message:
                "Logged out successfully."

        });

    }
);


/* ==============================
   START SERVER
============================== */


app.get("/api/trading/risk-preview", async (req,res) => {
    if(!mt5Session) return res.status(503).json({success:false,error:"MT5 is not connected."});
    try {
        const data=await runMt5("risk-preview",[],{symbol:String(req.query.symbol||"XAUUSD"),risk_percent:Number(req.query.risk||1),sl_pips:Number(req.query.sl||40)});
        res.status(data.success?200:400).json(data);
    } catch(e){res.status(500).json({success:false,error:e.message});}
});

app.post("/api/trading/apply-protection", requireAuth, async (req,res) => {
    if(!mt5Session) return res.status(503).json({success:false,error:"MT5 is not connected."});
    try {
        const data=await runMt5("apply-protection",[],{sl_pips:Number(req.body?.stopLossPips||40),tp_pips:Number(req.body?.takeProfitPips||120)});
        await refreshMt5Cache(true);
        res.status(data.success?200:400).json(data);
    } catch(e){res.status(500).json({success:false,error:e.message});}
});


// ================================
// QOA A+ TELEGRAM SIGNALS
// ================================

app.post("/api/telegram/qoa-signal", async (req, res) => {
    try {
        if (!telegramConfigured()) {
            return res.status(503).json({
                success: false,
                error: "Telegram is not configured."
            });
        }

        const {
            stage,
            signalId,
            symbol,
            timeframe,
            setup,
            direction,
            zoneHigh,
            zoneLow,
            entry,
            sl,
            tp,
            volume
        } = req.body || {};

        const validTimeframes = new Set(["M5", "M15", "H1"]);
        const validStages = new Set(["formed", "tapped"]);
        const validDirections = new Set(["BUY", "SELL"]);

        if (!validStages.has(String(stage || "").toLowerCase())) {
            return res.status(400).json({success:false,error:"stage must be formed or tapped."});
        }

        if (!validTimeframes.has(String(timeframe || "").toUpperCase())) {
            return res.status(400).json({success:false,error:"timeframe must be M5, M15 or H1."});
        }

        if (!validDirections.has(String(direction || "").toUpperCase())) {
            return res.status(400).json({success:false,error:"direction must be BUY or SELL."});
        }

        if (!symbol || !setup) {
            return res.status(400).json({success:false,error:"symbol and setup are required."});
        }

        const normalized = {
            symbol: String(symbol),
            timeframe: String(timeframe).toUpperCase(),
            setup: String(setup),
            direction: String(direction).toUpperCase(),
            zoneHigh: Number(zoneHigh || 0),
            zoneLow: Number(zoneLow || 0),
            entry: Number(entry || 0),
            sl: Number(sl || 0),
            tp: Number(tp || 0),
            volume: Number(volume || 0)
        };

        if (String(stage).toLowerCase() === "formed") {
            await sendTelegram([
                "🟣 A+ LEVEL FORMED",
                "",
                `Symbol: ${normalized.symbol}`,
                `Timeframe: ${normalized.timeframe}`,
                `Setup: ${normalized.setup}`,
                `Direction: ${normalized.direction}`,
                `Zone: ${normalized.zoneLow || "—"} → ${normalized.zoneHigh || "—"}`
            ].join("\n"));

            return res.json({success:true,stage:"formed"});
        }

        const id = String(signalId || `${Date.now()}_${Math.random().toString(36).slice(2,8)}`);

        pendingTelegramSignals.set(id, normalized);

        const message = [
            "🎯 A+ LEVEL TAPPED",
            "",
            `Symbol: ${normalized.symbol}`,
            `Timeframe: ${normalized.timeframe}`,
            `Setup: ${normalized.setup}`,
            `Direction: ${normalized.direction}`,
            `Entry: ${normalized.entry || "—"}`,
            `SL: ${normalized.sl || "—"}`,
            `TP: ${normalized.tp || "—"}`,
            `Lot: ${normalized.volume || "—"}`,
            "",
            "Choose an action:"
        ].join("\n");

        await sendTelegram(message, {
            reply_markup: {
                inline_keyboard: [[
                    {text:"✅ EXECUTE", callback_data:`execute:${id}`},
                    {text:"❌ IGNORE", callback_data:`ignore:${id}`}
                ]]
            }
        });

        return res.json({success:true,stage:"tapped",signalId:id});
    } catch (error) {
        console.error("QOA Telegram signal error:", error);
        return res.status(500).json({success:false,error:error.message});
    }
});

// TELEGRAM MONITOR STATUS
// ================================

app.get("/api/telegram/status", (req, res) => {
    res.json({
        success: true,
        configured: telegramConfigured(),
        connected: telegramState.connected,
        initialized: telegramState.initialized,
        accountKey: telegramState.accountKey,
        trackedOpenPositions: telegramState.positions.size,
        trackedClosedDeals: telegramState.closedDeals.size,
        lastClosedDealTimeMsc: telegramState.lastClosedDealTimeMsc,
        lastClosedDealTicket: telegramState.lastClosedDealTicket,
        lastPollAt: telegramState.lastPollAt,
        lastDataClosedDeals: telegramState.lastDataClosedDeals,
        lastDataHistory: telegramState.lastDataHistory,
        lastPollError: telegramState.lastPollError
    });
});

// ================================

// ================================
// MT5 CLOSED-DEAL DEBUG
// ================================

app.get("/api/mt5/closed-deals-debug", async (req, res) => {
    try {
        if (!mt5Session) {
            return res.json({success:false, connected:false, error:"MT5 is not connected."});
        }

        const data = await runMt5("closed-deals-debug");
        res.json(data);
    } catch (error) {
        res.status(500).json({success:false, error:error.message});
    }
});

// ================================
// TELEGRAM TEST
// ================================

app.get("/api/telegram/test", async (req, res) => {
    try {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const chatId = process.env.TELEGRAM_CHAT_ID;

        if (!token || !chatId) {
            return res.status(500).json({
                success: false,
                error: "Telegram token or chat ID is missing from .env"
            });
        }

        const message =
            "🔔 Quantum Orderflow\n\n" +
            "Telegram connection successful ✅\n" +
            "MT5 alert system is ready.";

        const response = await fetch(
            `https://api.telegram.org/bot${token}/sendMessage`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: message
                })
            }
        );

        const data = await response.json();

        if (!response.ok || !data.ok) {
            return res.status(500).json({
                success: false,
                error: data
            });
        }

        res.json({
            success: true,
            message: "Telegram message sent successfully"
        });

    } catch (error) {
        console.error("Telegram error:", error);

        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});


// ================================
// START SERVER
// ================================

app.listen(
    PORT,
    () => {

        console.log("");

        console.log(
            "===================================="
        );

        console.log(
            " Quantum Orderflow Algo"
        );

        console.log(
            " Trading Dashboard Server"
        );

        console.log(
            "===================================="
        );

        console.log(
            `Open: http://localhost:${PORT}`
        );

        console.log("");

    }
);