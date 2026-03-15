var showChangePasswordView = false;
var browsedUserEmail = null;
var ws = null;  // WebSocket connection

displayView = function(){
	if(showChangePasswordView == true){
		var passwordView = document.getElementById("changepasswordview").innerHTML; 
		document.body.innerHTML = passwordView; 
		return; 
	}
	// Load the welcome view HTML from the script tag and insert into body  
	if(localStorage.getItem("token") == null){
		var welcomeView = document.getElementById('welcomeview').innerHTML;
		document.body.innerHTML = welcomeView;
	}else{
		var profileview = document.getElementById("profileview").innerHTML;
		document.body.innerHTML = profileview;  
		displayUserInfo();
		// Re-establish WebSocket connection if user is logged in
		connectWebSocket();
	}
};

window.onload = function(){
	displayView();
};

async function responseHandler(response, targetDivId, context = '') {  
    const result = await response.json();
    const key = result.message || 'unknown';
    let messageToShow = '';
    switch (response.status) {
        case 400: // client sent bad data
            if (key === 'invalid_email')
                messageToShow = 'Invalid email format.';
            else if (key === 'missing_data')
                messageToShow = 'Form data missing or incorrect.';
            else
                messageToShow = 'Invalid request.';
            break;
        case 401: // not authenticated/unauthorized
            if (context === 'sign_in')
                messageToShow = 'Wrong username or password.';
            else if (context === 'change_password')
                messageToShow = 'Old password is incorrect.';
            else if (context === 'post_message' || context === 'browse_user')
                messageToShow = 'Session expired. Please sign in again.';
            else
                messageToShow = 'You are not signed in.';
            break;
        case 404: // not found/resource does not exist
            if (key === 'user_not_found') {
                if (context === 'browse_user')
                    messageToShow = 'The entered user does not exist.';
                else
                    messageToShow = 'User not found.';
            }
            else if (key === 'no_messages')
                messageToShow = 'No messages found for this user.';
            else
                messageToShow = 'The requested resource was not found.';
            break;
        case 409: // conflict/resource already exists
            if (key === 'user_exists' && context === 'sign_up')
                messageToShow = 'The username is already taken.';
            else
                messageToShow = 'Conflict occurred.';
            break;
        case 500: // Internal server error/server crashed
            messageToShow = 'Server error. Please try again later.';
            break;
        case 405: // Method not allowed
            messageToShow = 'Invalid request method.';
            break;
        default:
            messageToShow = 'Unexpected error occurred.';
    }
    document.getElementById(targetDivId).innerText = messageToShow;
}

authenticateSignup = async function(){
	var errorDiv = document.getElementById("authenticate_error");
	errorDiv.innerText = "";

	var password1 = document.getElementById("signup_password").value;
	var password2 = document.getElementById("signup_password_repeat").value;
	var email = document.getElementById("signup_username").value;

	if(password1.length < 5){
		errorDiv.innerText = "Password must be at least 5 characters";
		return false; 
	}

	if(password1 !== password2){
		errorDiv.innerText = "Passwords do not match";
		return false;		 
	}

	if(!isValidEmail(email)){
		errorDiv.innerText = "Invalid email format";
		return false;
	}

	var dataObject = {
		email: email,
		password: password1,
		firstname: document.getElementById("signup_firstname").value,
		familyname: document.getElementById("signup_lastname").value,
		gender: document.getElementById("gender").value,
		city: document.getElementById("signup_city").value,
		country: document.getElementById("signup_country").value,
	};

	try {

		// -------- SIGN UP --------
		const signUpResponse = await fetch('/sign_up', {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify(dataObject)
		});

		if (!signUpResponse.ok) {
			await responseHandler(signUpResponse, "authenticate_error", "sign_up");
			return false;
		}

		// -------- AUTO SIGN IN --------
		const signInResponse = await fetch('/sign_in', {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({username: email, password: password1})
		});

		if (!signInResponse.ok) {
			await responseHandler(signInResponse, "authenticate_error", "sign_in");
			return false;
		}

		const signInResult = await signInResponse.json();

		localStorage.setItem("token", signInResult.data);
		localStorage.setItem("email", email);

		displayView();

	} catch (error) {
		errorDiv.innerText = "Could not connect to server.";
		console.error(error);
	}

	return false; 
};

authenticateSignin = async function(){
	var username = document.getElementById("login_name"); 
	var password = document.getElementById("login_password"); 
	
	document.getElementById("login_error").innerText = "";

	try {
		const response = await fetch('/sign_in', {
			method: 'POST',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify({username: username.value, password: password.value})
		});
		
		if(!response.ok){
			await responseHandler(response, "login_error", "sign_in");
			return false; 
		}

		const result = await response.json(); 

		localStorage.setItem("token", result.data); 
		localStorage.setItem("email", username.value);

		displayView();

	} catch (error) {
		errorMessage("Could not connecting to server");
		console.error(error);
	}

	return false; 
};

errorMessage = function(message){
	document.getElementById("login_error").innerText = message; 
};

clearErrorMessage = function(){
	document.getElementById("login_error").innerText = ""; 
};

isValidEmail = function(email){
	if(!email || email.length === 0){
		return false;
	}

	var emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
	return emailRegex.test(email);
};

connectWebSocket = function(){
	var token = localStorage.getItem("token");
	
	if(!token){
		return;
	}
	
	// Close existing connection if any
	if(ws != null){
		ws.close();
	}
	
	try {
		ws = new WebSocket('ws://localhost:5000/ws');
		
		ws.onopen = function(){
			// Send token as first message
			ws.send(token);
			console.log('WebSocket connection established');
		};
	
		//auto-logout 
		ws.onmessage = function(event){
			var message = JSON.parse(event.data);
			
			if(message.type === 'logout'){
				// User was logged out from another session
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				ws.close();
				displayView();
			}
		};
		
		ws.onerror = function(error){
			console.error('WebSocket error:', error);
		};
		
		ws.onclose = function(){
			console.log('WebSocket connection closed');
		};
	} catch(error){
		console.error('Error establishing WebSocket:', error);
	}
};

showTab = function(tabId, button) {
    var tabs = document.getElementsByClassName("tabcontent");
    var buttons = document.getElementsByClassName("tablink");

	/* make every button invicible */
    for (var i = 0; i < tabs.length; i++) {
        tabs[i].style.display = "none";
    }

	/* make every button inactive */
    for (i = 0; i < buttons.length; i++) {
        buttons[i].classList.remove("active");
    }

	/* make the pressed button visible */
    document.getElementById(tabId).style.display = "block";

	if(tabId == "home"){
		displayUserInfo(); 
		displayWall(); 
	}
	/* make pressed button active */
    button.classList.add("active");
};

signOut = async function(){
	var token = localStorage.getItem("token");

	if (!token) {
		displayView();
		return;
	}

	try {

		const response = await fetch('/sign_out', {
			method: 'DELETE',
			headers: {
				'Authorization': token
			}
		});

		if (!response.ok) {
			await responseHandler(response, "login_error");
			return;
		}

		if (ws != null) {
			ws.close();
		}

		localStorage.removeItem("token");
		localStorage.removeItem("email");

		displayView();

	} catch (error) {
		console.error("Could not connect to server", error);
	}
};

changePasswordView = function(){
	showChangePasswordView = true; 
	displayView(); 
};

closeChangePasswordView = function() {
	showChangePasswordView = false; 
	displayView(); 
};

changePassword = async function() {
	var errorDiv = document.getElementById("password_error");
	errorDiv.innerText = "";

	var oldPassword = document.getElementById("old_password").value; 
	var newPassword = document.getElementById("new_password").value; 
	var newPasswordRepeat = document.getElementById("new_password_repeat").value; 
	var token = localStorage.getItem("token"); 
	
	if(newPassword.length < 5){
		errorDiv.innerText = "Password must be at least 5 characters";
		return false; 
	}

	if(newPassword !== newPasswordRepeat){
		errorDiv.innerText = "Passwords do not match";  
		return false; 
	}

	try {

		const response = await fetch('/change_password',{
			method: 'PUT',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': token
			},
			body: JSON.stringify({
				oldpassword: oldPassword, 
				newpassword: newPassword
			})
		});

		if (!response.ok){ 
			await responseHandler(response, "password_error", "change_password");
			return false;
		}

		// success
		closeChangePasswordView();

	} catch (error) {
		errorDiv.innerText = "Could not connect to server.";
		console.error(error);
	}
};

displayUserInfo = async function(){
	var token = localStorage.getItem("token"); 

	try {

		const response = await fetch('/get_user_data_by_token', {
			method: 'GET',
			headers: {
				'Authorization': token
			}
		});

		if (!response.ok) {

			// if token is invalid logout
			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			console.error("Failed to fetch user data");
			return;
		}

		const result = await response.json();

		document.getElementById("welcome-text").innerHTML =
			"User: " + result.data.firstname + " " + result.data.familyname + ", " + 
			result.data.gender + ", " + result.data.city + " " + result.data.country + 
			", " + result.data.email;

	} catch (error) {
		console.error("Server connection error", error);
	}
};

displayWall = async function(){

	var token = localStorage.getItem("token"); 

	try {

		const response = await fetch('/get_user_messages_by_token',{
			method: 'GET',
			headers: {
				'Authorization': token
			}
		}); 

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			console.error("Failed to fetch messages");
			return;
		}

		const result = await response.json();

		var wall = document.getElementById("message_wall"); 
		wall.innerHTML = ""; 

		for(var i = 0; i < result.data.length; i++){
			var entry = document.createElement("p");
			entry.draggable = true;
			entry.textContent = result.data[i].writer + ": " + result.data[i].content;
			entry.addEventListener("dragstart", function(event) {
				event.dataTransfer.setData("text/plain", event.target.textContent);
			});
			wall.appendChild(entry);
		}


	} catch (error) {
		console.error("Server connection error", error);
	}
};

postUserMessage = async function(){
	var content = document.getElementById("post_message").value; 
	var token = localStorage.getItem("token"); 
	var toEmail = localStorage.getItem("email"); 
	var errorDiv = document.getElementById("post_error");

	errorDiv.innerText = "";

	if(content == ""){
		errorDiv.innerText = "Message cannot be empty.";
		return false; 
	}

	try {

		const response = await fetch('/post_message',{
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': token
			},
			body: JSON.stringify({
				message: content, 
				email: toEmail
			})
		});

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			await responseHandler(response, "post_error", "post_message");
			return;
		}

		// success
		document.getElementById("post_message").value = ""; 
		await displayWall(); 

	} catch (error) {
		errorDiv.innerText = "Could not connect to server.";
		console.error(error);
	}
};

searchUserByEmail = async function(){
	var email = document.getElementById("browse_email").value;
	var token = localStorage.getItem("token");
	var errorDiv = document.getElementById("browse_error");

	errorDiv.innerText = "";

	if(email == ""){
		errorDiv.innerText = "Please enter an email address";
		return false;
	}
	
	try {

		const response = await fetch(`/get_user_data_by_email/${email}`, {
			method: 'GET',
			headers: {
				'Authorization': token
			}
		});

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			await responseHandler(response, "browse_error", "browse_user");
			document.getElementById("browse_result").innerHTML = "";
			return false;
		}

		// success
		browsedUserEmail = email;

		createBrowsedUserStructure();
		await displayBrowsedUserPage();
		await displayBrowsedUserWall();

	} catch (error) {
		errorDiv.innerText = "Could not connect to server.";
		console.error(error);
	}

	return false;
};

createBrowsedUserStructure = function(){
	document.getElementById("browse_result").innerHTML = document.getElementById("browseduserview").innerHTML;
};

displayBrowsedUserPage = async function(){
	var token = localStorage.getItem("token");

	try {

		const response = await fetch(`/get_user_data_by_email/${browsedUserEmail}`, {
			method: 'GET',
			headers: {
				'Authorization': token
			}
		});

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			console.error("Failed to fetch browsed user info");
			return;
		}

		const result = await response.json();

		document.getElementById("browsed_user_info").innerHTML =
			"User: " + result.data.firstname + " " + result.data.familyname + ", " + 
			result.data.gender + ", " + result.data.city + " " + result.data.country + 
			", " + result.data.email;

	} catch (error) {
		console.error("Server connection error", error);
	}
};

displayBrowsedUserWall = async function(){
	var token = localStorage.getItem("token");

	try {

		const response = await fetch(`/get_user_messages_by_email/${browsedUserEmail}`, {
			method: 'GET',
			headers: {
				'Authorization': token
			}
		});

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			console.error("Failed to fetch browsed user wall");
			return;
		}

		const result = await response.json();

		var wall = document.getElementById("browsed_message_wall");
		wall.innerHTML = "";

		for(var i = 0; i < result.data.length; i++){
			var entry = document.createElement("p");
			entry.draggable = true;
			entry.textContent = result.data[i].writer + ": " + result.data[i].content;
			entry.addEventListener("dragstart", function(event) {
				event.dataTransfer.setData("text/plain", event.target.textContent);
			});
			wall.appendChild(entry);
		}


	} catch (error) {
		console.error("Server connection error", error);
	}
};

postMessageToBrowsedUser = async function(){
	var content = document.getElementById("post_browsed_message").value;
	var token = localStorage.getItem("token");
	var errorDiv = document.getElementById("browsed_post_error");

	errorDiv.innerText = "";

	if(content == ""){
		errorDiv.innerText = "Message cannot be empty.";
		return false;
	}
	
	try {

		const response = await fetch('/post_message',{
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': token
			},
			body: JSON.stringify({
				message: content, 
				email: browsedUserEmail
			})
		});

		if (!response.ok) {

			if (response.status === 401) {
				localStorage.removeItem("token");
				localStorage.removeItem("email");
				displayView();
				return;
			}

			await responseHandler(response, "browsed_post_error", "post_messages");
			return;
		}

		// success
		document.getElementById("post_browsed_message").value = "";
		await displayBrowsedUserWall();

	} catch (error) {
		errorDiv.innerText = "Could not connect to server.";
		console.error(error);
	}
};