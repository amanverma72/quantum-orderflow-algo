import MetaTrader5 as mt5
import json


if not mt5.initialize():

    print("MT5 connection failed")
    print(mt5.last_error())

    quit()


positions = mt5.positions_get()


if positions is None:

    print("Error:")
    print(mt5.last_error())


elif len(positions) == 0:

    print("NO OPEN POSITIONS")


else:

    print("OPEN POSITIONS:", len(positions))

    for position in positions:

        print()
        print("Ticket:", position.ticket)
        print("Symbol:", position.symbol)
        print("Type:", position.type)
        print("Volume:", position.volume)
        print("Entry Price:", position.price_open)
        print("Current Price:", position.price_current)
        print("Stop Loss:", position.sl)
        print("Take Profit:", position.tp)
        print("Profit:", position.profit)
        print("Magic:", position.magic)


mt5.shutdown()