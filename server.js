const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const path = require("path");
const { execFile, spawn } = require("child_process");

require("dotenv").config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;

/* ==============================
   MT5 CONNECTION
============================== */

app.post("/api/mt5/connect", (req, res) => {

    const { login, password, server } = req.body;

    if (!login || !password || !server) {
        return res.status(400).json({
            success: false,
            connected: false,
            error: "MT5 login, password and server are required."
        });
    }

    const python = spawn(
        process.env.PYTHON_PATH || "python",
        [
            path.join(__dirname, "mt5_bridge.py"),
            "connect"
        ],
        {
            stdio: ["pipe", "pipe", "pipe"]
        }
    );

    let stdout = "";
    let stderr = "";

    python.stdout.on("data", (data) => {
        stdout += data.toString();
    });

    python.stderr.on("data", (data) => {
        stderr += data.toString();
    });

    python.on("error", (error) => {

        console.error("MT5 connect process error:", error.message);

        return res.status(500).json({
            success: false,
            connected: false,
            error: error.message
        });

    });

    python.on("close", (code) => {

        if (code !== 0) {

            console.error("MT5 connect stderr:", stderr);

            return res.status(500).json({
                success: false,
                connected: false,
                error: stderr || "MT5 connection failed."
            });

        }

        try {

            const data = JSON.parse(stdout.trim());

            if (!data.success) {
                return res.status(400).json(data);
            }

            return res.json(data);

        } catch (parseError) {

            console.error("MT5 connect JSON error:", parseError);
            console.error("Python output:", stdout);

            return res.status(500).json({
                success: false,
                connected: false,
                error: "Invalid response from MT5 connection."
            });
        }

    });

    // Send credentials through stdin.
    // They are NOT placed in command-line arguments.
    python.stdin.write(
        JSON.stringify({
            login: String(login).trim(),
            password: String(password),
            server: String(server).trim()
        })
    );

    python.stdin.end();

});

app.get(
    "/api/mt5/status",
    (req, res) => {

        execFile(
            process.env.PYTHON_PATH || "python",
            [
                path.join(__dirname, "mt5_bridge.py")
            ],
            {
                timeout: 10000
            },
            (error, stdout, stderr) => {

                if (error) {

                    console.error(
                        "MT5 bridge error:",
                        error.message
                    );

                    return res
                        .status(500)
                        .json({

                            success: false,

                            connected: false,

                            error:
                                error.message

                        });

                }


                try {

                    const data =
                        JSON.parse(
                            stdout.trim()
                        );


                    if (!data.success) {

                        return res
                            .status(500)
                            .json({

                                success: false,

                                connected: false,

                                error:
                                    data.error

                            });

                    }


                    res.json({

                        success: true,

                        connected: true,

                        account:
                            data.account,

                        positions: data.positions,

                        statistics:
                            data.statistics,

                        market:
                            data.market

                    });

                }

                catch (parseError) {

                    console.error(
                        "MT5 JSON error:",
                        parseError
                    );

                    console.error(
                        "Python output:",
                        stdout
                    );

                    res
                        .status(500)
                        .json({

                            success: false,

                            connected: false,

                            error:
                                "Invalid response from MT5 bridge."

                        });

                }

            }

        );

    }
);

/* ==============================
   CLOSE SINGLE MT5 POSITION
============================== */

app.post(
    "/api/mt5/close",
    (req, res) => {

        const { ticket } = req.body;

        if (!ticket) {

            return res
                .status(400)
                .json({
                    success: false,
                    error: "Position ticket is required."
                });

        }


        execFile(
            process.env.PYTHON_PATH || "python",

            [
                path.join(
                    __dirname,
                    "mt5_bridge.py"
                ),

                "close",

                String(ticket)
            ],

            {
                timeout: 15000
            },

            (error, stdout, stderr) => {

                if (error) {

                    console.error(
                        "MT5 close error:",
                        error.message
                    );

                    return res
                        .status(500)
                        .json({
                            success: false,
                            error: error.message
                        });

                }


                try {

                    const data =
                        JSON.parse(
                            stdout.trim()
                        );


                    if (!data.success) {

                        return res
                            .status(400)
                            .json(data);

                    }


                    return res.json(data);

                }

                catch (parseError) {

                    console.error(
                        "MT5 close JSON error:",
                        parseError
                    );

                    console.error(
                        "Python output:",
                        stdout
                    );

                    return res
                        .status(500)
                        .json({
                            success: false,
                            error:
                                "Invalid response from MT5 close command."
                        });

                }

            }

        );

    }
);


/* ==============================
   CLOSE ALL MT5 POSITIONS
============================== */

app.post(
    "/api/mt5/close-all",
    (req, res) => {

        execFile(
            process.env.PYTHON_PATH || "python",

            [
                path.join(
                    __dirname,
                    "mt5_bridge.py"
                ),

                "close-all"
            ],

            {
                timeout: 30000
            },

            (error, stdout, stderr) => {

                if (error) {

                    console.error(
                        "MT5 close-all error:",
                        error.message
                    );

                    return res
                        .status(500)
                        .json({
                            success: false,
                            error: error.message
                        });

                }


                try {

                    const data =
                        JSON.parse(
                            stdout.trim()
                        );


                    if (!data.success) {

                        return res
                            .status(400)
                            .json(data);

                    }


                    return res.json(data);

                }

                catch (parseError) {

                    console.error(
                        "MT5 close-all JSON error:",
                        parseError
                    );

                    console.error(
                        "Python output:",
                        stdout
                    );

                    return res
                        .status(500)
                        .json({
                            success: false,
                            error:
                                "Invalid response from MT5 close-all command."
                        });

                }

            }

        );

    }
);

/* ==============================
   MIDDLEWARE
============================== */


app.use(cookieParser());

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