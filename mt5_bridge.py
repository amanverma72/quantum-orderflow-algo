import json
import sys
import datetime as _dt

import MetaTrader5 as mt5


def utc_now():
    """Return an aware UTC datetime for MT5 history queries."""
    return _dt.datetime.now(_dt.timezone.utc)


def utc_days_ago(days):
    return utc_now() - _dt.timedelta(days=days)

# =========================================================
# RISK / PROTECTION HELPERS
# =========================================================

def pip_size(info):
    point=float(getattr(info,"point",0.0) or 0.0)
    digits=int(getattr(info,"digits",0) or 0)
    return point*10 if digits in (3,5) else point


def risk_preview(symbol, risk_percent, sl_pips):
    info=mt5.symbol_info(symbol)
    account=mt5.account_info()
    if info is None or account is None:
        return {"success":False,"error":f"Symbol/account unavailable: {symbol}"}
    p=pip_size(info)
    tick_size=float(getattr(info,"trade_tick_size",0) or 0)
    tick_value=float(getattr(info,"trade_tick_value",0) or 0)
    if p<=0 or tick_size<=0 or tick_value<=0:
        return {"success":False,"error":f"MT5 tick data unavailable for {symbol}"}
    risk_money=float(account.equity)*float(risk_percent)/100.0
    sl_price=float(sl_pips)*p
    loss_per_lot=(sl_price/tick_size)*tick_value
    raw_lot=risk_money/loss_per_lot if loss_per_lot>0 else 0
    vmin=float(info.volume_min); vmax=float(info.volume_max); step=float(info.volume_step)
    lot=max(vmin,min(vmax,raw_lot))
    if step>0: lot=round((lot-vmin)/step)*step+vmin
    return {"success":True,"symbol":symbol,"equity":float(account.equity),"risk_percent":float(risk_percent),"risk_money":round(risk_money,2),"sl_pips":float(sl_pips),"pip_size":p,"estimated_lot":round(lot,8),"volume_min":vmin,"volume_max":vmax,"volume_step":step,"tick_value":tick_value,"tick_size":tick_size}


def apply_protection(sl_pips, tp_pips):
    positions=mt5.positions_get() or []
    updated=[]
    for pos in positions:
        info=mt5.symbol_info(pos.symbol)
        if info is None: continue
        p=pip_size(info)
        if p<=0: continue
        sl_dist=float(sl_pips)*p; tp_dist=float(tp_pips)*p
        if pos.type==mt5.POSITION_TYPE_BUY:
            sl=pos.price_open-sl_dist; tp=pos.price_open+tp_dist
        else:
            sl=pos.price_open+sl_dist; tp=pos.price_open-tp_dist
        digits=int(getattr(info,"digits",5) or 5)
        request={"action":mt5.TRADE_ACTION_SLTP,"position":pos.ticket,"symbol":pos.symbol,"sl":round(sl,digits),"tp":round(tp,digits)}
        result=mt5.order_send(request)
        ok=result is not None and result.retcode==mt5.TRADE_RETCODE_DONE
        updated.append({"ticket":pos.ticket,"symbol":pos.symbol,"success":ok,"sl":round(sl,digits),"tp":round(tp,digits),"error":None if ok else (result.comment if result else str(mt5.last_error()))})
    return {"success":True,"updated":updated}


# =========================================================
# OPEN ONE POSITION
# =========================================================

def open_trade(symbol, direction, volume, sl=0.0, tp=0.0, comment="Quantum QOA Telegram"):

    try:
        symbol = str(symbol).strip()
        direction = str(direction).upper().strip()
        volume = float(volume)

        if direction not in ("BUY", "SELL"):
            return {"success": False, "error": "Direction must be BUY or SELL."}

        if volume <= 0:
            return {"success": False, "error": "Volume must be greater than zero."}

        info = mt5.symbol_info(symbol)

        if info is None:
            return {"success": False, "error": f"Symbol information unavailable: {symbol}"}

        if not info.visible and not mt5.symbol_select(symbol, True):
            return {"success": False, "error": f"Could not select {symbol}"}

        tick = mt5.symbol_info_tick(symbol)

        if tick is None:
            return {"success": False, "error": f"Could not get price for {symbol}"}

        volume_min = float(getattr(info, "volume_min", 0) or 0)
        volume_max = float(getattr(info, "volume_max", 0) or 0)
        volume_step = float(getattr(info, "volume_step", 0) or 0)

        if volume_min and volume < volume_min:
            return {"success": False, "error": f"Volume {volume} is below MT5 minimum {volume_min}."}
        if volume_max and volume > volume_max:
            return {"success": False, "error": f"Volume {volume} exceeds MT5 maximum {volume_max}."}

        if volume_step > 0:
            steps = round((volume - volume_min) / volume_step)
            volume = volume_min + steps * volume_step

        order_type = mt5.ORDER_TYPE_BUY if direction == "BUY" else mt5.ORDER_TYPE_SELL
        price = float(tick.ask if direction == "BUY" else tick.bid)

        digits = int(getattr(info, "digits", 5) or 5)
        sl = float(sl or 0)
        tp = float(tp or 0)

        if sl > 0:
            sl = round(sl, digits)
        if tp > 0:
            tp = round(tp, digits)

        filling_mode = int(getattr(info, "filling_mode", 0) or 0)
        if filling_mode & 1:
            type_filling = mt5.ORDER_FILLING_FOK
        elif filling_mode & 2:
            type_filling = mt5.ORDER_FILLING_IOC
        else:
            type_filling = mt5.ORDER_FILLING_RETURN

        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": symbol,
            "volume": volume,
            "type": order_type,
            "price": price,
            "sl": sl,
            "tp": tp,
            "deviation": 20,
            "magic": 260501,
            "comment": str(comment)[:31],
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": type_filling,
        }

        check = mt5.order_check(request)

        if check is None:
            return {"success": False, "error": f"Order check failed: {mt5.last_error()}"}

        if check.retcode != 0:
            return {"success": False, "retcode": check.retcode, "error": f"Order check failed: {check.comment}"}

        result = mt5.order_send(request)

        if result is None:
            return {"success": False, "error": f"Order send failed: {mt5.last_error()}"}

        if result.retcode in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_DONE_PARTIAL):
            return {
                "success": True,
                "ticket": int(getattr(result, "order", 0) or getattr(result, "deal", 0) or 0),
                "deal": int(getattr(result, "deal", 0) or 0),
                "symbol": symbol,
                "direction": direction,
                "volume": volume,
                "entry": price,
                "sl": sl,
                "tp": tp,
                "retcode": result.retcode,
                "message": result.comment,
            }

        return {
            "success": False,
            "retcode": result.retcode,
            "error": result.comment,
        }

    except Exception as e:
        return {"success": False, "error": str(e)}


# =========================================================
# CLOSE ONE POSITION
# =========================================================


def close_position(ticket):

    try:
        ticket = int(ticket)

        positions = mt5.positions_get(ticket=ticket)

        if not positions:
            return {"success": False, "error": f"Position {ticket} not found"}

        position = positions[0]

        symbol = position.symbol
        volume = position.volume

        symbol_info = mt5.symbol_info(symbol)

        if symbol_info is None:
            return {
                "success": False,
                "error": f"Symbol information unavailable: {symbol}",
            }

        if not symbol_info.visible:
            if not mt5.symbol_select(symbol, True):
                return {"success": False, "error": f"Could not select {symbol}"}

        tick = mt5.symbol_info_tick(symbol)

        if tick is None:
            return {"success": False, "error": f"Could not get price for {symbol}"}

        if position.type == mt5.POSITION_TYPE_BUY:
            order_type = mt5.ORDER_TYPE_SELL
            price = tick.bid
        else:
            order_type = mt5.ORDER_TYPE_BUY
            price = tick.ask

        filling_mode = symbol_info.filling_mode

        if filling_mode & 1:
            type_filling = mt5.ORDER_FILLING_FOK
        elif filling_mode & 2:
            type_filling = mt5.ORDER_FILLING_IOC
        else:
            type_filling = mt5.ORDER_FILLING_RETURN

        request = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": symbol,
            "volume": volume,
            "type": order_type,
            "position": position.ticket,
            "price": price,
            "deviation": 20,
            "magic": 0,
            "comment": "Quantum Dashboard Close",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": type_filling,
        }

        check = mt5.order_check(request)

        if check is None:
            return {
                "success": False,
                "ticket": position.ticket,
                "symbol": symbol,
                "error": f"Order check failed: {mt5.last_error()}",
            }

        if check.retcode != 0:
            return {
                "success": False,
                "ticket": position.ticket,
                "symbol": symbol,
                "retcode": check.retcode,
                "error": f"Order check failed: {check.comment}",
            }

        result = mt5.order_send(request)

        if result is None:
            return {
                "success": False,
                "ticket": position.ticket,
                "symbol": symbol,
                "error": f"Order send failed: {mt5.last_error()}",
            }

        if result.retcode in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_DONE_PARTIAL):
            return {
                "success": True,
                "ticket": position.ticket,
                "symbol": symbol,
                "volume": volume,
                "retcode": result.retcode,
                "message": result.comment,
            }

        return {
            "success": False,
            "ticket": position.ticket,
            "symbol": symbol,
            "volume": volume,
            "retcode": result.retcode,
            "error": result.comment,
        }

    except Exception as e:

        return {"success": False, "error": str(e)}


# =========================================================
# CLOSE ALL POSITIONS
# =========================================================


def close_all_positions():

    try:

        positions = mt5.positions_get()

        if positions is None:
            return {"success": False, "error": str(mt5.last_error())}

        if len(positions) == 0:
            return {
                "success": True,
                "closed": [],
                "failed": [],
                "message": "No open positions",
            }

        closed = []
        failed = []

        for position in positions:

            result = close_position(position.ticket)

            if result.get("success"):

                closed.append(
                    {
                        "ticket": position.ticket,
                        "symbol": position.symbol,
                        "volume": position.volume,
                    }
                )

            else:

                failed.append(
                    {
                        "ticket": position.ticket,
                        "symbol": position.symbol,
                        "error": result.get("error"),
                    }
                )

        return {
            "success": len(failed) == 0,
            "closed": closed,
            "failed": failed,
            "message": (
                "All positions closed successfully"
                if len(failed) == 0
                else "Some positions could not be closed"
            ),
        }

    except Exception as e:

        return {"success": False, "error": str(e)}


# =========================================================
# RAW CLOSED DEALS
# =========================================================
#
# MT5 distinguishes between open/entry deals and exit deals.
# We keep the raw exit deal ticket so the dashboard/Telegram
# monitor can detect every newly closed deal immediately,
# including a position that opens and closes between polls.
# =========================================================

def get_closed_deals_for_position(position_id):

    try:
        position_id = int(position_id)
    except Exception:
        return []

    if position_id <= 0:
        return []

    try:
        deals = mt5.history_deals_get(position=position_id) or []
    except Exception:
        deals = []

    rows = []

    for deal in deals:
        if deal.entry not in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY):
            continue

        rows.append({
            "deal_ticket": int(deal.ticket),
            "position_id": int(getattr(deal, "position_id", 0) or 0),
            "order_ticket": int(getattr(deal, "order", 0) or 0),
            "symbol": str(deal.symbol),
            "entry": int(deal.entry),
            "type": int(deal.type),
            "reason_code": int(getattr(deal, "reason", -1)),
            "time": int(deal.time),
            "time_msc": int(getattr(deal, "time_msc", 0) or 0),
            "exit": float(deal.price),
            "close_volume": float(deal.volume),
            "pnl": float(getattr(deal, "profit", 0.0) or 0.0) + float(getattr(deal, "commission", 0.0) or 0.0) + float(getattr(deal, "swap", 0.0) or 0.0) + float(getattr(deal, "fee", 0.0) or 0.0),
            "profit": float(getattr(deal, "profit", 0.0) or 0.0),
            "commission": float(getattr(deal, "commission", 0.0) or 0.0),
            "swap": float(getattr(deal, "swap", 0.0) or 0.0),
            "fee": float(getattr(deal, "fee", 0.0) or 0.0),
            "comment": str(getattr(deal, "comment", "") or ""),
            "direction": "BUY" if deal.type == mt5.DEAL_TYPE_SELL else "SELL",
            "result": "WIN" if (float(getattr(deal, "profit", 0.0) or 0.0) + float(getattr(deal, "commission", 0.0) or 0.0) + float(getattr(deal, "swap", 0.0) or 0.0) + float(getattr(deal, "fee", 0.0) or 0.0)) > 0 else ("LOSS" if (float(getattr(deal, "profit", 0.0) or 0.0) + float(getattr(deal, "commission", 0.0) or 0.0) + float(getattr(deal, "swap", 0.0) or 0.0) + float(getattr(deal, "fee", 0.0) or 0.0)) < 0 else "BREAKEVEN"),
            "reason": str(getattr(deal, "comment", "") or "Closed"),
        })

    rows.sort(key=lambda x: (x["time_msc"], x["deal_ticket"]))
    return rows


def get_closed_deals(days=30):

    # MT5 expects UTC datetimes for history queries. Using local naive
    # datetimes here can make a newly closed deal fall outside the query
    # window on machines whose timezone is not UTC.
    end = utc_now()
    start = end - _dt.timedelta(days=days)

    deals = None
    try:
        deals = mt5.history_deals_get(start, end)
    except Exception:
        deals = None

    # Defensive fallback for older MT5 Python builds.
    if deals is None:
        try:
            deals = mt5.history_deals_get(
                _dt.datetime.utcnow(),
                _dt.datetime.utcnow()
            )
        except Exception:
            deals = None

    if deals is None:
        return []

    entry_cache = {}
    closed = []

    for deal in deals:

        if deal.entry not in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY):
            continue

        position_id = int(getattr(deal, "position_id", 0) or 0)
        entry_price = 0.0
        direction = "BUY" if deal.type == mt5.DEAL_TYPE_SELL else "SELL"

        if position_id:

            if position_id not in entry_cache:

                try:
                    related = mt5.history_deals_get(position=position_id) or []

                    for related_deal in related:

                        if related_deal.entry == mt5.DEAL_ENTRY_IN:

                            entry_cache[position_id] = {
                                "price": float(related_deal.price),
                                "volume": float(related_deal.volume),
                                "direction": (
                                    "BUY"
                                    if related_deal.type == mt5.DEAL_TYPE_BUY
                                    else "SELL"
                                ),
                            }
                            break

                except Exception:
                    entry_cache[position_id] = None

            entry_data = entry_cache.get(position_id)

            if entry_data:
                entry_price = entry_data["price"]
                direction = entry_data["direction"]

        profit = float(getattr(deal, "profit", 0.0) or 0.0)
        commission = float(getattr(deal, "commission", 0.0) or 0.0)
        swap = float(getattr(deal, "swap", 0.0) or 0.0)
        fee = float(getattr(deal, "fee", 0.0) or 0.0)
        net_pnl = profit + commission + swap + fee

        reason_code = int(getattr(deal, "reason", -1))
        comment = str(getattr(deal, "comment", "") or "")

        if reason_code == getattr(mt5, "DEAL_REASON_SL", 4):
            reason = "Stop Loss"
        elif reason_code == getattr(mt5, "DEAL_REASON_TP", 5):
            reason = "Take Profit"
        elif comment:
            reason = comment
        else:
            reason = "Closed"

        closed.append({
            "deal_ticket": int(deal.ticket),
            "ticket": int(deal.ticket),
            "order_ticket": int(getattr(deal, "order", 0) or 0),
            "position_id": position_id,
            "symbol": str(deal.symbol),
            "direction": direction,
            "entry": round(entry_price, 8),
            "exit": round(float(deal.price), 8),
            "lot": round(
                float(
                    entry_data["volume"]
                    if position_id and entry_cache.get(position_id)
                    else deal.volume
                ),
                8
            ),
            "close_volume": round(float(deal.volume), 8),
            "pnl": round(net_pnl, 2),
            "profit": round(profit, 2),
            "commission": round(commission, 2),
            "swap": round(swap, 2),
            "fee": round(fee, 2),
            "reason": reason,
            "reason_code": reason_code,
            "comment": comment,
            "time": int(deal.time),
            "time_msc": int(getattr(deal, "time_msc", 0) or 0),
            "date": _dt.datetime.fromtimestamp(deal.time).strftime("%Y-%m-%d"),
            "time_text": _dt.datetime.fromtimestamp(deal.time).strftime("%H:%M:%S"),
            "result": (
                "WIN" if net_pnl > 0
                else "LOSS" if net_pnl < 0
                else "BREAKEVEN"
            ),
        })

    closed.sort(
        key=lambda x: (
            int(x.get("time_msc", 0)),
            int(x.get("deal_ticket", 0))
        ),
        reverse=True
    )

    return closed


# =========================================================
# TRADE HISTORY
# =========================================================


def get_trade_history(days=90):

    # Always query MT5 history in UTC.
    end = utc_now()
    start = end - _dt.timedelta(days=days)

    try:
        deals = mt5.history_deals_get(start, end)
    except Exception:
        deals = None

    if deals is None:
        return []

    groups = {}

    for deal in deals:

        # Only exit deals
        if deal.entry not in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY):
            continue

        position_id = int(getattr(deal, "position_id", 0) or 0)

        key = position_id if position_id else int(deal.ticket)

        if key not in groups:

            groups[key] = {
                "ticket": int(deal.ticket),
                "position_id": position_id,
                "symbol": str(deal.symbol),
                "direction": "BUY" if deal.type == mt5.DEAL_TYPE_SELL else "SELL",
                "entry": 0.0,
                "exit": float(deal.price),
                "lot": float(deal.volume),
                "sl": 0.0,
                "tp": 0.0,
                "pnl": 0.0,
                "commission": 0.0,
                "swap": 0.0,
                "fee": 0.0,
                "time": int(deal.time),
                "time_msc": int(getattr(deal, "time_msc", 0) or 0),
                "reason": str(getattr(deal, "comment", "") or "Closed"),
                "reason_code": int(getattr(deal, "reason", -1)),
            }

        item = groups[key]

        item["pnl"] += float(getattr(deal, "profit", 0.0) or 0.0)

        item["commission"] += float(getattr(deal, "commission", 0.0) or 0.0)

        item["swap"] += float(getattr(deal, "swap", 0.0) or 0.0)
        item["fee"] += float(getattr(deal, "fee", 0.0) or 0.0)

        deal_time_msc = int(getattr(deal, "time_msc", 0) or 0)
        item_time_msc = int(item.get("time_msc", 0) or 0)

        if deal_time_msc >= item_time_msc:

            item["ticket"] = int(deal.ticket)

            item["exit"] = float(deal.price)

            item["lot"] = float(deal.volume)

            item["time"] = int(deal.time)
            item["time_msc"] = deal_time_msc

            comment = str(getattr(deal, "comment", "") or "")

            if comment:
                item["reason"] = comment

            item["reason_code"] = int(getattr(deal, "reason", -1))

    # =====================================================
    # RECOVER ENTRY DATA
    # =====================================================

    for key, item in groups.items():

        position_id = item["position_id"]

        if position_id:

            try:

                position_deals = (
                    mt5.history_deals_get(start, end, position=position_id) or []
                )

                for deal in position_deals:

                    if deal.entry == mt5.DEAL_ENTRY_IN:

                        item["entry"] = float(deal.price)

                        item["lot"] = float(deal.volume)

                        item["direction"] = (
                            "BUY" if deal.type == mt5.DEAL_TYPE_BUY else "SELL"
                        )

                        break

            except Exception:
                pass

    # =====================================================
    # FORMAT
    # =====================================================

    for item in groups.values():

        item["net_pnl"] = (
            item["pnl"] +
            item["commission"] +
            item["swap"] +
            item.get("fee", 0.0)
        )

        dt = _dt.datetime.fromtimestamp(item["time"])

        item["date"] = dt.strftime("%Y-%m-%d")

        item["time_text"] = dt.strftime("%H:%M:%S")

        if item["net_pnl"] > 0:
            item["result"] = "WIN"

        elif item["net_pnl"] < 0:
            item["result"] = "LOSS"

        else:
            item["result"] = "BREAKEVEN"

        item["pnl"] = round(item["net_pnl"], 2)

        item["entry"] = round(item["entry"], 8)

        item["exit"] = round(item["exit"], 8)

        item["lot"] = round(item["lot"], 2)

        item["sl"] = round(item["sl"], 8)

        item["tp"] = round(item["tp"], 8)

    result = list(groups.values())

    result.sort(key=lambda x: x["time"], reverse=True)

    return result


# =========================================================
# STATISTICS
# =========================================================


def calculate_statistics(history):

    total = len(history)

    wins = sum(1 for x in history if x["pnl"] > 0)

    losses = sum(1 for x in history if x["pnl"] < 0)

    gross_profit = sum(x["pnl"] for x in history if x["pnl"] > 0)

    gross_loss = abs(sum(x["pnl"] for x in history if x["pnl"] < 0))

    running = 0.0
    peak = 0.0
    max_dd_money = 0.0

    for trade in reversed(history):

        running += trade["pnl"]

        peak = max(peak, running)

        max_dd_money = max(max_dd_money, peak - running)

    account = mt5.account_info()

    starting_balance = (float(account.balance) - float(sum(x["pnl"] for x in history))) if account else 0.0

    max_dd_pct = (
        (max_dd_money / starting_balance) * 100 if starting_balance > 0 else 0.0
    )

    return {
        "total_trades": total,
        "winning_trades": wins,
        "losing_trades": losses,
        "win_rate": (wins / total * 100) if total else 0.0,
        "profit_factor": (
            gross_profit / gross_loss
            if gross_loss > 0
            else (gross_profit if gross_profit > 0 else 0.0)
        ),
        "max_drawdown": max_dd_pct,
        "gross_profit": round(gross_profit, 2),
        "gross_loss": round(gross_loss, 2),
        "net_profit": round(sum(x["pnl"] for x in history), 2),
    }


# =========================================================
# GOLD MARKET DATA + M5 CANDLES
# =========================================================


def get_market_data():

    gold_symbols = ["XAUUSD", "XAUUSD.x", "XAUUSDm", "GOLD", "GOLD.x"]

    symbol = None
    tick = None

    # =====================================================
    # FIND GOLD SYMBOL
    # =====================================================

    for candidate in gold_symbols:

        info = mt5.symbol_info(candidate)

        if info is None:
            continue

        if not info.visible:

            mt5.symbol_select(candidate, True)

        current_tick = mt5.symbol_info_tick(candidate)

        if current_tick is not None:

            symbol = candidate
            tick = current_tick

            break

    # =====================================================
    # NO GOLD FOUND
    # =====================================================

    if symbol is None:

        return {"symbol": None, "bid": 0, "ask": 0, "spread": 0, "candles": []}

    # =====================================================
    # MULTI-TIMEFRAME CANDLES
    # =====================================================

    timeframe_map = {
        "M5": mt5.TIMEFRAME_M5,
        "M15": mt5.TIMEFRAME_M15,
        "H1": mt5.TIMEFRAME_H1,
    }

    candles_by_timeframe = {}

    for name, timeframe in timeframe_map.items():

        rates = mt5.copy_rates_from_pos(symbol, timeframe, 0, 200)
        candles = []

        if rates is not None:

            for candle in rates:

                candles.append(
                    {
                        "time": int(candle["time"]),
                        "open": float(candle["open"]),
                        "high": float(candle["high"]),
                        "low": float(candle["low"]),
                        "close": float(candle["close"]),
                        "volume": int(candle["tick_volume"]),
                    }
                )

        candles_by_timeframe[name] = candles

    # Keep the original `candles` field as M5 for existing dashboard code.
    candles = candles_by_timeframe.get("M5", [])


    # =====================================================
    # MARKET RESULT
    # =====================================================

    return {
        "symbol": symbol,
        "bid": float(tick.bid) if tick else 0,
        "ask": float(tick.ask) if tick else 0,
        "spread": float(tick.ask - tick.bid) if tick else 0,
        "candles": candles,
        "candles_by_timeframe": candles_by_timeframe,
        "supported_timeframes": ["M5", "M15", "H1"],
    }


# =========================================================
# GET COMPLETE DASHBOARD DATA
# =========================================================


def get_dashboard_data():

    account = mt5.account_info()

    if account is None:

        return {"success": False, "connected": False, "error": str(mt5.last_error())}

    terminal = mt5.terminal_info()

    terminal_data = {
        "trade_allowed": bool(terminal.trade_allowed) if terminal else False,
        "connected": bool(terminal.connected) if terminal else False,
        "tradeapi_disabled": bool(getattr(terminal, "tradeapi_disabled", False)) if terminal else False,
    }

    # =====================================================
    # OPEN POSITIONS
    # =====================================================

    positions = mt5.positions_get()

    open_positions = []

    if positions:

        for position in positions:

            position_type = "BUY" if position.type == mt5.POSITION_TYPE_BUY else "SELL"

            open_positions.append(
                {
                    "ticket": position.ticket,
                    "symbol": position.symbol,
                    "type": position_type,
                    "volume": position.volume,
                    "open_time": position.time,
                    "entry_price": position.price_open,
                    "current_price": position.price_current,
                    "stop_loss": position.sl,
                    "take_profit": position.tp,
                    "profit": position.profit,
                    "magic": position.magic,
                }
            )

    # =====================================================
    # HISTORY
    # =====================================================

    history = get_trade_history(90)

    # Raw recent exit deals are used by Node for immediate
    # Telegram close notifications. This is intentionally
    # separate from the grouped history table.
    closed_deals = get_closed_deals(30)

    statistics = calculate_statistics(history)

    # =====================================================
    # MARKET
    # =====================================================

    market = get_market_data()

    # =====================================================
    # FINAL DATA
    # =====================================================

    return {
        "success": True,
        "connected": True,
        "terminal": terminal_data,
        "connection": {
            "broker": str(getattr(account, "company", "")),
            "server": str(getattr(account, "server", "")),
            "login": int(account.login),
        },
        "account": {
            "login": account.login,
            "name": account.name,
            "server": account.server,
            "company": account.company,
            "currency": account.currency,
            "balance": account.balance,
            "equity": account.equity,
            "profit": account.profit,
            "margin": account.margin,
            "free_margin": account.margin_free,
            "margin_level": account.margin_level,
            "leverage": account.leverage,
            "trade_allowed": account.trade_allowed,
        },
        "positions": open_positions,
        "history": history,
        "closed_deals": closed_deals,
        "statistics": statistics,
        "market": market,
    }


# =========================================================
# CONNECT MT5 ACCOUNT
# =========================================================


def read_credentials():

    try:
        raw = sys.stdin.read()
        if not raw.strip():
            return None
        data = json.loads(raw)
        if data.get("login") and data.get("password") and data.get("server"):
            return data
    except Exception:
        pass
    return None


def initialize_account(credentials=None):

    if not mt5.initialize():
        return False, str(mt5.last_error())

    if credentials:
        try:
            login = int(credentials["login"])
            server = str(credentials["server"]).strip()
            password = str(credentials["password"])

            if not mt5.login(login=login, password=password, server=server):
                error = str(mt5.last_error())
                mt5.shutdown()
                return False, error

            # Verify that the terminal is actually logged into the exact
            # account/server requested by the dashboard. This prevents data
            # from another MT5 account from being displayed accidentally.
            account = mt5.account_info()
            if account is None:
                error = str(mt5.last_error())
                mt5.shutdown()
                return False, error

            actual_login = int(account.login)
            actual_server = str(account.server)

            if actual_login != login:
                mt5.shutdown()
                return False, f"MT5 account mismatch: requested {login}, connected {actual_login}."

            # Server names can include broker-specific suffixes. Require an
            # exact match when the selected server is Pepperstone-Demo, and
            # otherwise expose the real server returned by MT5.
            if server == "Pepperstone-Demo" and actual_server != server:
                mt5.shutdown()
                return False, f"MT5 server mismatch: requested {server}, connected {actual_server}."

        except Exception as e:
            mt5.shutdown()
            return False, str(e)

    return True, None


def connect_mt5():

    try:

        # -------------------------------------------------
        # READ LOGIN DATA FROM NODE
        # -------------------------------------------------

        data = read_credentials()

        if not data:

            print(
                json.dumps(
                    {
                        "success": False,
                        "connected": False,
                        "error": "No MT5 login data received.",
                    }
                )
            )

            return


        # -------------------------------------------------
        # INITIALIZE
        # -------------------------------------------------

        ok, error = initialize_account(data)

        if not ok:
            print(json.dumps({"success":False,"connected":False,"error":f"MT5 login failed: {error}"}))
            return

        # -------------------------------------------------
        # RETURN COMPLETE DASHBOARD DATA
        # -------------------------------------------------

        result = get_dashboard_data()

        print(json.dumps(result))

        mt5.shutdown()

    except json.JSONDecodeError as e:

        print(
            json.dumps(
                {
                    "success": False,
                    "connected": False,
                    "error": f"Invalid JSON input: {e}",
                }
            )
        )

    except KeyError as e:

        print(
            json.dumps(
                {
                    "success": False,
                    "connected": False,
                    "error": f"Missing login field: {e}",
                }
            )
        )

    except Exception as e:

        print(json.dumps({"success": False, "connected": False, "error": str(e)}))


# =========================================================
# NORMAL DASHBOARD MODE
# =========================================================


def main():

    try:

        credentials = read_credentials()

        ok, error = initialize_account(credentials)

        if not ok:
            print(json.dumps({"success":False,"connected":False,"error":error}))
            return

        result = get_dashboard_data()
        print(json.dumps(result))

        mt5.shutdown()

    except Exception as e:
        print(json.dumps({"success":False,"connected":False,"error":str(e)}))


# =========================================================
# PROGRAM START
# =========================================================

if __name__ == "__main__":

    # =====================================================
    # CONNECT
    # =====================================================

    if len(sys.argv) >= 2 and sys.argv[1] == "connect":

        connect_mt5()

    # =====================================================
    # CLOSED DEALS FOR ONE POSITION
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "closed-deals-for-position":

        if len(sys.argv) < 3:
            print(json.dumps({"success": False, "deals": [], "error": "Position ID required"}))
            sys.exit(1)

        credentials = read_credentials()
        ok, error = initialize_account(credentials)
        if not ok:
            print(json.dumps({"success": False, "connected": False, "deals": [], "error": error}))
        else:
            try:
                position_id = int(sys.argv[2])
                deals = get_closed_deals_for_position(position_id)
                print(json.dumps({
                    "success": True,
                    "connected": True,
                    "position_id": position_id,
                    "deals": deals,
                    "count": len(deals),
                    "mt5_last_error": str(mt5.last_error())
                }))
            finally:
                mt5.shutdown()

    # =====================================================
    # CLOSED DEAL DEBUG
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "closed-deals-debug":

        credentials = read_credentials()
        ok, error = initialize_account(credentials)

        if not ok:
            print(json.dumps({"success": False, "connected": False, "error": error}))
        else:
            try:
                now = utc_now()
                start = now - _dt.timedelta(days=3)
                deals = mt5.history_deals_get(start, now) or []
                rows = []
                for deal in deals:
                    if deal.entry not in (mt5.DEAL_ENTRY_OUT, mt5.DEAL_ENTRY_OUT_BY):
                        continue
                    rows.append({
                        "ticket": int(deal.ticket),
                        "position_id": int(getattr(deal, "position_id", 0) or 0),
                        "order": int(getattr(deal, "order", 0) or 0),
                        "symbol": str(deal.symbol),
                        "entry": int(deal.entry),
                        "type": int(deal.type),
                        "reason": int(getattr(deal, "reason", -1)),
                        "time": int(deal.time),
                        "time_msc": int(getattr(deal, "time_msc", 0) or 0),
                        "price": float(deal.price),
                        "volume": float(deal.volume),
                        "profit": float(getattr(deal, "profit", 0.0) or 0.0),
                        "commission": float(getattr(deal, "commission", 0.0) or 0.0),
                        "swap": float(getattr(deal, "swap", 0.0) or 0.0),
                        "fee": float(getattr(deal, "fee", 0.0) or 0.0),
                        "comment": str(getattr(deal, "comment", "") or "")
                    })
                rows.sort(key=lambda x: (x["time_msc"], x["ticket"]), reverse=True)
                print(json.dumps({
                    "success": True,
                    "connected": True,
                    "account": get_dashboard_data().get("account", {}),
                    "utc_now": now.isoformat(),
                    "exit_deals_last_3_days": rows[:100],
                    "count": len(rows),
                    "mt5_last_error": str(mt5.last_error())
                }))
            finally:
                mt5.shutdown()

    # =====================================================
    # RISK PREVIEW
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "risk-preview":
        data=read_credentials() or {}
        ok,error=initialize_account(data)
        if not ok:
            print(json.dumps({"success":False,"error":error})); sys.exit(1)
        try:
            print(json.dumps(risk_preview(str(data.get("symbol","XAUUSD")),float(data.get("risk_percent",1)),float(data.get("sl_pips",40)))))
        finally: mt5.shutdown()

    # =====================================================
    # APPLY PROTECTION
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "apply-protection":
        data=read_credentials() or {}
        ok,error=initialize_account(data)
        if not ok:
            print(json.dumps({"success":False,"error":error})); sys.exit(1)
        try:
            print(json.dumps(apply_protection(float(data.get("sl_pips",40)),float(data.get("tp_pips",120)))))
        finally: mt5.shutdown()

    # =====================================================
    # OPEN ONE
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "open":
        credentials = read_credentials()
        ok, error = initialize_account(credentials)
        if not ok:
            print(json.dumps({"success": False, "error": error}))
            sys.exit(1)

        try:
            print(json.dumps(open_trade(
                str((credentials or {}).get("symbol", "")),
                str((credentials or {}).get("direction", "")),
                float((credentials or {}).get("volume", 0)),
                float((credentials or {}).get("sl", 0)),
                float((credentials or {}).get("tp", 0)),
                str((credentials or {}).get("comment", "Quantum QOA Telegram"))
            )))
        finally:
            mt5.shutdown()

    # =====================================================
    # CLOSE ONE
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "close":

        if len(sys.argv) < 3:

            print(json.dumps({"success": False, "error": "Position ticket required"}))

            sys.exit(1)

        ticket = sys.argv[2]

        credentials = read_credentials()
        ok, error = initialize_account(credentials)
        if not ok:
            print(json.dumps({"success": False, "error": error}))
            sys.exit(1)

        try:
            result = close_position(ticket)

            print(json.dumps(result))

        finally:

            mt5.shutdown()

    # =====================================================
    # CLOSE ALL
    # =====================================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "close-all":

        credentials = read_credentials()
        ok, error = initialize_account(credentials)
        if not ok:
            print(json.dumps({"success": False, "error": error}))
            sys.exit(1)

        try:
            result = close_all_positions()

            print(json.dumps(result))

        finally:

            mt5.shutdown()

    # =====================================================
    # NORMAL MODE
    # =====================================================

    else:

        main()
