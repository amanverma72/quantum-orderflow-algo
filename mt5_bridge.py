import MetaTrader5 as mt5
import json
import sys
import os


# =========================================
# TRY TO CLOSE ONE POSITION
# =========================================


def close_position(ticket):

    positions = mt5.positions_get(ticket=int(ticket))

    if not positions:
        return {"success": False, "error": "Position not found"}

    position = positions[0]

    symbol = position.symbol
    volume = position.volume

    # Make sure symbol is available
    if not mt5.symbol_select(symbol, True):
        return {"success": False, "error": f"Could not select {symbol}"}

    # Current price
    tick = mt5.symbol_info_tick(symbol)

    if tick is None:
        return {"success": False, "error": f"Could not get price for {symbol}"}

    # Reverse the position
    if position.type == mt5.POSITION_TYPE_BUY:
        order_type = mt5.ORDER_TYPE_SELL
        price = tick.bid

    else:
        order_type = mt5.ORDER_TYPE_BUY
        price = tick.ask

    # =========================================
    # TRY DIFFERENT FILLING MODES
    # =========================================

    filling_modes = [
        mt5.ORDER_FILLING_FOK,
        mt5.ORDER_FILLING_IOC,
        mt5.ORDER_FILLING_RETURN,
    ]

    errors = []

    for filling_mode in filling_modes:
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
            "type_filling": filling_mode,
        }

        result = mt5.order_send(request)

        # =================================
        # SUCCESS
        # =================================

        if result is not None:
            if result.retcode == mt5.TRADE_RETCODE_DONE:
                return {
                    "success": True,
                    "ticket": position.ticket,
                    "symbol": symbol,
                    "volume": volume,
                    "message": "Position closed successfully",
                }

            errors.append(
                {
                    "filling_mode": filling_mode,
                    "retcode": result.retcode,
                    "comment": result.comment,
                }
            )

        else:
            errors.append(
                {
                    "filling_mode": filling_mode,
                    "retcode": None,
                    "comment": str(mt5.last_error()),
                }
            )

    # =========================================
    # ALL MODES FAILED
    # =========================================

    return {
        "success": False,
        "ticket": position.ticket,
        "symbol": symbol,
        "error": "All filling modes failed",
        "details": errors,
    }


# =========================================
# CLOSE ALL POSITIONS
# =========================================


def close_all_positions():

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
                    "details": result.get("details"),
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


# =========================================
# CONNECT MT5 ACCOUNT
# =========================================


def connect_mt5():

    try:
        # Read credentials from Node.js stdin
        input_data = sys.stdin.read()

        if not input_data:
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

        data = json.loads(input_data)

        login = int(data["login"])
        password = data["password"]
        server = data["server"]

        # Initialize MetaTrader 5
        if not mt5.initialize():
            print(
                json.dumps(
                    {
                        "success": False,
                        "connected": False,
                        "error": str(mt5.last_error()),
                    }
                )
            )

            return

        # Login to the selected MT5 account
        logged_in = mt5.login(login=login, password=password, server=server)

        if not logged_in:
            error = mt5.last_error()

            mt5.shutdown()

            print(
                json.dumps(
                    {
                        "success": False,
                        "connected": False,
                        "error": f"MT5 login failed: {error}",
                    }
                )
            )

            return

        # Get the account after successful login
        account = mt5.account_info()

        if account is None:
            error = mt5.last_error()

            mt5.shutdown()

            print(
                json.dumps(
                    {
                        "success": False,
                        "connected": False,
                        "error": f"Could not read MT5 account: {error}",
                    }
                )
            )

            return

        result = {
            "success": True,
            "connected": True,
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
        }

        print(json.dumps(result))

        # Do not print the password anywhere.
        mt5.shutdown()

    except Exception as e:
        print(json.dumps({"success": False, "connected": False, "error": str(e)}))



# =========================================
# CONNECT MT5 ACCOUNT
# =========================================

def connect_mt5():

    try:

        input_data = sys.stdin.read()

        if not input_data:
            print(json.dumps({
                "success": False,
                "connected": False,
                "error": "No MT5 login data received."
            }))
            return

        data = json.loads(input_data)

        login = int(data["login"])
        password = data["password"]
        server = data["server"]

        if not mt5.initialize():

            print(json.dumps({
                "success": False,
                "connected": False,
                "error": str(mt5.last_error())
            }))

            return

        logged_in = mt5.login(
            login=login,
            password=password,
            server=server
        )

        if not logged_in:

            error = mt5.last_error()

            mt5.shutdown()

            print(json.dumps({
                "success": False,
                "connected": False,
                "error": f"MT5 login failed: {error}"
            }))

            return

        account = mt5.account_info()

        if account is None:

            error = mt5.last_error()

            mt5.shutdown()

            print(json.dumps({
                "success": False,
                "connected": False,
                "error": f"Could not read MT5 account: {error}"
            }))

            return

        result = {
            "success": True,
            "connected": True,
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
                "trade_allowed": account.trade_allowed
            }
        }

        print(json.dumps(result))

        mt5.shutdown()

    except Exception as e:

        print(json.dumps({
            "success": False,
            "connected": False,
            "error": str(e)
        }))

# =========================================
# DASHBOARD DATA
# =========================================


def main():

    try:
        if not mt5.initialize():
            print(json.dumps({"success": False, "error": str(mt5.last_error())}))

            return

        account = mt5.account_info()

        if account is None:
            print(json.dumps({"success": False, "error": str(mt5.last_error())}))

            mt5.shutdown()

            return

        # =================================
        # OPEN POSITIONS
        # =================================

        positions = mt5.positions_get()

        open_positions = []

        if positions:
            for position in positions:
                if position.type == mt5.POSITION_TYPE_BUY:
                    position_type = "BUY"

                else:
                    position_type = "SELL"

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

        # =================================
        # XAUUSD MARKET DATA
        # =================================

        symbol = "XAUUSD"

        if not mt5.symbol_select(symbol, True):
            symbol = None

        tick = None

        if symbol:
            tick = mt5.symbol_info_tick(symbol)

        # =================================
        # RESULT
        # =================================

        result = {
            "success": True,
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
            "market": None,
        }

        if tick:
            result["market"] = {
                "symbol": symbol,
                "bid": tick.bid,
                "ask": tick.ask,
                "spread": tick.ask - tick.bid,
            }

        print(json.dumps(result))

        mt5.shutdown()

    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))


# =========================================
# PROGRAM START
# =========================================

if __name__ == "__main__":
    
    
    # =====================================
    # CONNECT MT5 ACCOUNT
    # =====================================

    if len(sys.argv) >= 2 and sys.argv[1] == "connect":
        connect_mt5()

    # =====================================
    # CLOSE ONE
    # =====================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "close":
        if len(sys.argv) < 3:
            print(json.dumps({"success": False, "error": "Position ticket required"}))

            sys.exit(1)

        ticket = sys.argv[2]

        if not mt5.initialize():
            print(json.dumps({"success": False, "error": str(mt5.last_error())}))

            sys.exit(1)

        try:
            result = close_position(ticket)

            print(json.dumps(result))

        finally:
            mt5.shutdown()

    # =====================================
    # CLOSE ALL
    # =====================================

    elif len(sys.argv) >= 2 and sys.argv[1] == "close-all":
        if not mt5.initialize():
            print(json.dumps({"success": False, "error": str(mt5.last_error())}))

            sys.exit(1)

        try:
            result = close_all_positions()

            print(json.dumps(result))

        finally:
            mt5.shutdown()

    # =====================================
    # NORMAL DASHBOARD DATA
    # =====================================

    else:
        main()
