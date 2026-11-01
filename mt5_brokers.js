const mt5Brokers = [
    {
        id: "blue-guardian",
        name: "Blue Guardian",
        servers: [
            {
                id: "blueguardian-server",
                name: "BlueGuardian-Server",
                type: "Live"
            }
        ]
    },

    {
        id: "fundednext",
        name: "FundedNext",
        servers: [
            {
                id: "fundednext-server",
                name: "FundedNext-Server",
                type: "Live"
            },
            {
                id: "fundednext-demo",
                name: "FundedNext-Demo",
                type: "Demo"
            }
        ]
    },

    {
        id: "xm-global",
        name: "XM Global",
        servers: [
            {
                id: "xmglobal-mt5",
                name: "XMGlobal-MT5",
                type: "Live"
            },
            {
                id: "xmglobal-demo",
                name: "XMGlobal-Demo",
                type: "Demo"
            }
        ]
    },

    {
        id: "metaquotes",
        name: "MetaQuotes",
        servers: [
            {
                id: "metaquotes-demo",
                name: "MetaQuotes-Demo",
                type: "Demo"
            },
            {
                id: "metaquotes-live",
                name: "MetaQuotes-Live",
                type: "Live"
            }
        ]
    },

    {
        id: "pepperstone",
        name: "Pepperstone Group Limited",
        servers: [
            {
                id: "pepperstone-demo",
                name: "Pepperstone-Demo",
                type: "Demo"
            }
        ]
    },

    {
        id: "exness",
        name: "Exness",
        servers: [
            {
                id: "exness-mt5real",
                name: "Exness-MT5Real",
                type: "Live"
            },
            {
                id: "exness-mt5trial",
                name: "Exness-MT5Trial",
                type: "Demo"
            }
        ]
    }
];

module.exports = mt5Brokers;