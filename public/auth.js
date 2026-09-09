const loginTab =
    document.getElementById(
        "loginTab"
    );


const signupTab =
    document.getElementById(
        "signupTab"
    );


const loginForm =
    document.getElementById(
        "loginForm"
    );


const signupForm =
    document.getElementById(
        "signupForm"
    );


const message =
    document.getElementById(
        "message"
    );


/* ==========================
   CHECK EXISTING LOGIN
========================== */

async function checkExistingLogin() {

    try {

        const response =
            await fetch(
                "/api/me"
            );


        const data =
            await response.json();


        if (data.loggedIn) {

            window.location.href =
                "/dashboard.html";

        }

    }

    catch {

        console.log(
            "No active login session."
        );

    }

}


checkExistingLogin();


/* ==========================
   LOGIN TAB
========================== */

loginTab.addEventListener(
    "click",
    () => {

        loginTab.classList.add(
            "active"
        );

        signupTab.classList.remove(
            "active"
        );

        loginForm.classList.remove(
            "hidden"
        );

        signupForm.classList.add(
            "hidden"
        );

        clearMessage();

    }
);


/* ==========================
   SIGNUP TAB
========================== */

signupTab.addEventListener(
    "click",
    () => {

        signupTab.classList.add(
            "active"
        );

        loginTab.classList.remove(
            "active"
        );

        signupForm.classList.remove(
            "hidden"
        );

        loginForm.classList.add(
            "hidden"
        );

        clearMessage();

    }
);


/* ==========================
   LOGIN
========================== */

loginForm.addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();


        const email =
            document.getElementById(
                "loginEmail"
            ).value.trim();


        const password =
            document.getElementById(
                "loginPassword"
            ).value;


        showMessage(
            "Signing in...",
            "success"
        );


        try {

            const response =
                await fetch(
                    "/api/login",
                    {

                        method:
                            "POST",

                        headers: {

                            "Content-Type":
                                "application/json"

                        },

                        body:
                            JSON.stringify({

                                email,
                                password

                            })

                    }
                );


            const data =
                await response.json();


            if (!response.ok) {

                showMessage(
                    data.message,
                    "error"
                );

                return;

            }


            showMessage(
                "Login successful...",
                "success"
            );


            setTimeout(
                () => {

                    window.location.href =
                        "/dashboard.html";

                },
                700
            );

        }

        catch (error) {

            console.error(error);

            showMessage(
                "Could not connect to the server.",
                "error"
            );

        }

    }
);


/* ==========================
   SIGNUP
========================== */

signupForm.addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();


        const name =
            document.getElementById(
                "signupName"
            ).value.trim();


        const email =
            document.getElementById(
                "signupEmail"
            ).value.trim();


        const password =
            document.getElementById(
                "signupPassword"
            ).value;


        showMessage(
            "Creating account...",
            "success"
        );


        try {

            const response =
                await fetch(
                    "/api/signup",
                    {

                        method:
                            "POST",

                        headers: {

                            "Content-Type":
                                "application/json"

                        },

                        body:
                            JSON.stringify({

                                name,
                                email,
                                password

                            })

                    }
                );


            const data =
                await response.json();


            if (!response.ok) {

                showMessage(
                    data.message,
                    "error"
                );

                return;

            }


            showMessage(
                "Account created successfully...",
                "success"
            );


            setTimeout(
                () => {

                    window.location.href =
                        "/dashboard.html";

                },
                700
            );

        }

        catch (error) {

            console.error(error);

            showMessage(
                "Could not connect to the server.",
                "error"
            );

        }

    }
);


/* ==========================
   MESSAGE HELPERS
========================== */

function showMessage(
    text,
    type
) {

    message.textContent =
        text;

    message.className =
        `message ${type}`;

}


function clearMessage() {

    message.textContent = "";

    message.className =
        "message";

}