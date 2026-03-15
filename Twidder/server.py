from flask import Flask, request, jsonify, send_from_directory
from flask_sock import Sock
import database_helper as db
import secrets
import re

app = Flask(__name__, static_folder='.', static_url_path='')
sock = Sock(app)

# Store active WebSocket connections: maps email -> websocket
ws_connections = {}

# Initialize the database when the server starts
db.init_db()

# Close database connection at end of request
app.teardown_appcontext(db.disconnect_db)

# Helper functions for consistent API responses
def error_response(message, error_code):
    return jsonify({
        'success': False,
        'message': message,
        'data': None
    }), error_code

def success_response(message, data=None, success_code=200):
    return jsonify({
        'success': True,
        'message': message,
        'data': data
    }), success_code

def is_valid_email(email):
    # The Regex Pattern
    # 1. ^[a-zA-Z0-9._%+-]+  : Starts with letters, numbers, or . _ % + - (more symbols can be added if needed)
    # 2. @                   : Followed by the @ symbol
    # 3. [a-zA-Z0-9.-]+      : Followed by the domain name
    # 4. \.[a-zA-Z]{2,}$     : Ends with a dot and at least 2 letters
    # + means "one or more of the preceeding element"
    # \ is used to "escape" the dot, since a dot normally matches any character in regex
    # $ means "end of string"
    
    if not email or len(email) == 0:
        return False

    return re.fullmatch(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email) is not None

# Serve the home page
@app.route('/')
def index():
    return send_from_directory('static', 'client.html')


@app.route('/sign_up', methods=['POST'])
def sign_up():

    data = request.get_json() or {}

    required_fields = ['email', 'password', 'firstname', 'familyname', 'gender', 'city', 'country']

    for field in required_fields:
        if field not in data or not isinstance(data[field], str):
            return error_response('missing_data', 400)

    email = data['email']
    password = data['password']
    firstname = data['firstname']
    familyname = data['familyname']
    gender = data['gender']
    city = data['city']
    country = data['country']

    if not is_valid_email(email):
        return error_response('invalid_email', 400)

    try:
        if db.user_exists(email):
            return error_response('user_exists', 409)

        success = db.create_user(email, password, firstname, familyname, gender, city, country)

        if success:
            return success_response('Successfully created a new user.', None, 201)
        else:
            return error_response('server_error', 500)

    except Exception:
        return error_response('server_error', 500)


@app.route('/sign_in', methods=['POST'])
def sign_in():

    try:
        data = request.get_json() or {}

        email = data.get('username')
        password = data.get('password')

        if not email or not password:
            return error_response('missing_data', 400)

        user = db.get_user(email)

        if user is None or user[1] != password:
            return error_response('invalid_credentials', 401)

        db.delete_user_tokens(email)

        letters = "abcdefghiklmnopqrstuvwwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"
        token = ""
        for i in range(36):
            token += letters[secrets.randbelow(len(letters))]

        db.save_token(token, email)

        if email in ws_connections:
            try:
                ws_connections[email].send('{"type": "logout"}')
                ws_connections[email].close()
            finally:
                if email in ws_connections:
                    del ws_connections[email]

        return success_response('Successfully signed in.', token, 200)

    except Exception:
        return error_response('server_error', 500)

@app.route('/get_user_data_by_token', methods=['GET'])
def get_user_data_by_token():
    token = request.headers.get('Authorization')

    if not token or token == 'None':
        return error_response('not_signed_in', 401)

    try:
        email = db.get_email_by_token(token)
        if email is None:
            return error_response('not_signed_in', 401)

        user_data = db.get_user_public(email)
        if user_data is None:
            return error_response('user_not_found', 404)

        return success_response('User data retrieved.', user_data, 200)

    except Exception:
        return error_response('server_error', 500)


@app.route('/get_user_messages_by_token', methods=['GET'])
def get_user_messages_by_token():
    token = request.headers.get('Authorization')

    if not token or token == 'None':
        return error_response('not_signed_in', 401)

    try:
        email = db.get_email_by_token(token)
        if email is None:
            return error_response('not_signed_in', 401)

        messages = db.get_messages_by_email(email)
        if not messages:
            return error_response('no_messages', 404)

        return success_response('User messages retrieved.', messages, 200)

    except Exception:
        return error_response('server_error', 500)


@app.route('/post_message', methods=['POST'])
def post_message():
    data = request.get_json() or {}
    token = request.headers.get('Authorization')

    if not token or token == 'None':
        return error_response('not_signed_in', 401)

    message = data.get('message')
    to_email = data.get('email')

    if not message:
        return error_response('missing_data', 400)

    if not to_email:
        return error_response('missing_data', 400)

    try:
        from_email = db.get_email_by_token(token)
        if from_email is None:
            return error_response('not_signed_in', 401)

        if not db.user_exists(to_email):
            return error_response('user_not_found', 404)

        db.save_message(from_email, to_email, message)

        return success_response('Message posted', None, 201)

    except Exception:
        return error_response('server_error', 500)


@app.route('/get_user_messages_by_email/<email>', methods=['GET'])
def get_user_messages_by_email_endpoint(email):
    token = request.headers.get('Authorization')

    if not token or token == 'None':
        return error_response('not_signed_in', 401)

    if not email or email == 'None':
        return error_response('missing_data', 400)

    try:
        if db.get_email_by_token(token) is None:
            return error_response('not_signed_in', 401)

        if not db.user_exists(email):
            return error_response('user_not_found', 404)

        messages = db.get_messages_by_email(email)

        return success_response('User messages retrieved.', messages, 200)

    except Exception:
        return error_response('server_error', 500)

@app.route('/get_user_data_by_email/<email>', methods=['GET'])
def get_user_data_by_email(email):
    token = request.headers.get('Authorization')

    if not token or token == 'None':
        return error_response('not_signed_in', 401)

    if not email or email == 'None':
        return error_response('missing_data', 400)

    try:
        if db.get_email_by_token(token) is None:
            return error_response('not_signed_in', 401)

        user_data = db.get_user_public(email)
        if user_data is None:
            return error_response('user_not_found', 404)

        return success_response('User data retrieved.', user_data, 200)

    except Exception:
        return error_response('server_error', 500)


@app.route('/change_password', methods=['PUT'])
def change_password():
    data = request.get_json() or {}
    token = request.headers.get('Authorization')

    if not token:
        return error_response('not_signed_in', 401)

    old_password = data.get('oldpassword')
    new_password = data.get('newpassword')

    if not old_password or not new_password:
        return error_response('missing_data', 400)

    try:
        email = db.get_email_by_token(token)
        if email is None:
            return error_response('not_signed_in', 401)

        user = db.get_user(email)
        if user is None or user[1] != old_password:
            return error_response('invalid_credentials', 401)

        db.update_password(email, new_password)

        return success_response('Password changed.', None, 200)

    except Exception:
        return error_response('server_error', 500)


@app.route('/sign_out', methods=['DELETE'])
def sign_out():
    token = request.headers.get('Authorization')

    if not token:
        return error_response('missing_data', 400)

    try:
        email = db.get_email_by_token(token)
        if email is None:
            return error_response('not_signed_in', 401)

        db.delete_token(token)

        if email in ws_connections:
            try:
                ws_connections[email].close()
            finally:
                del ws_connections[email]

        return success_response('Successfully signed out.', None, 200)

    except Exception:
        return error_response('server_error', 500)


@sock.route('/ws')
def websocket(ws):
    # Receive token as first message
    token = ws.receive()
    
    # Authenticate token
    email = db.get_email_by_token(token)
    if email is None:
        ws.close()
        return
    
    # If user already has an active connection, notify old client to logout
    if email in ws_connections:
        try:
            ws_connections[email].send('{"type": "logout"}')
            ws_connections[email].close()
        finally:
            if email in ws_connections:
                del ws_connections[email]
    
    # Store new connection
    ws_connections[email] = ws
    
    try:
        # Keep connection alive and listen for messages
        while True:
            data = ws.receive()
            if data is None:
                break
    finally:
        # Remove connection when client disconnects
        if email in ws_connections and ws_connections[email] == ws:
            del ws_connections[email]


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
