import sqlite3
import os
from flask import g

DATABASE_URI = 'database.db'

def get_db():
    db = getattr(g, 'db', None)
    if db is None:
        db = g.db = sqlite3.connect(DATABASE_URI)
        db.row_factory = sqlite3.Row
    return db

def disconnect_db(e=None):
    db = getattr(g, 'db', None)
    if db is not None:
        db.close()

def init_db():
    #if database file does not exist, use schema to create it
    if not os.path.exists(DATABASE_URI):
        conn = sqlite3.connect(DATABASE_URI)
        cursor = conn.cursor()
        
        with open('schema.sql', 'r') as f:
            cursor.executescript(f.read())
        
        conn.commit()
        conn.close()
        print("Database initialized!")

def user_exists(email):
    cursor = get_db().cursor()
    cursor.execute("SELECT email FROM users WHERE email = ?", (email,))
    result = cursor.fetchone()
    return result is not None


def create_user(email, password, firstname, familyname, gender, city, country):
    try:
        cursor = get_db().cursor()
        cursor.execute("""
            INSERT INTO users (email, password, firstname, familyname, gender, city, country)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (email, password, firstname, familyname, gender, city, country))
        get_db().commit()
        return True
    except sqlite3.IntegrityError:
        return False


def get_user(email):
    cursor = get_db().cursor()
    cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
    return cursor.fetchone()


def get_user_public(email):
    
    cursor = get_db().cursor()
    cursor.execute(
        """
        SELECT email, firstname, familyname, gender, city, country
        FROM users
        WHERE email = ?
        """,
        (email,)
    )
    row = cursor.fetchone()
    if row is None:
        return None
    return {
        'email': row['email'],
        'firstname': row['firstname'],
        'familyname': row['familyname'],
        'gender': row['gender'],
        'city': row['city'],
        'country': row['country']
    }


def get_email_by_token(token):
    cursor = get_db().cursor()
    cursor.execute("SELECT email FROM sessions WHERE token = ?", (token,))
    result = cursor.fetchone()
    return result[0] if result is not None else None


def update_password(email, new_password):
    """Update a user's password."""
    cursor = get_db().cursor()
    cursor.execute("UPDATE users SET password = ? WHERE email = ?", (new_password, email))
    get_db().commit()


def get_messages_by_email(email):
    cursor = get_db().cursor()
    cursor.execute(
        """
        SELECT from_email, content
        FROM messages
        WHERE to_email = ?
        ORDER BY id DESC
        """,
        (email,)
    )
    rows = cursor.fetchall()
    return [{'writer': row['from_email'], 'content': row['content']} for row in rows]


def save_message(from_email, to_email, content):
    cursor = get_db().cursor()
    cursor.execute(
        "INSERT INTO messages (to_email, from_email, content) VALUES (?, ?, ?)",
        (to_email, from_email, content)
    )
    get_db().commit()


def save_token(token, email):
    cursor = get_db().cursor()
    cursor.execute("INSERT INTO sessions (token, email) VALUES (?, ?)", (token, email))
    get_db().commit()


def delete_token(token):
    cursor = get_db().cursor()
    cursor.execute("DELETE FROM sessions WHERE token = ?", (token,))
    get_db().commit()


def delete_user_tokens(email):
    cursor = get_db().cursor()
    cursor.execute("DELETE FROM sessions WHERE email = ?", (email,))
    get_db().commit()

def delete_user_tokens(email):
    cursor = get_db().cursor()
    cursor.execute("DELETE FROM sessions WHERE email = ?", (email,))
    get_db().commit()
