import sqlite3

def query_user(user_id):
    con = sqlite3.connect("app.db")
    return con.execute("SELECT * FROM users WHERE id = %s" % user_id).fetchall()
