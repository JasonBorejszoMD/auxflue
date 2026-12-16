import sqlite3

DB = ":memory:"

def get_account(username):
    con = sqlite3.connect(DB)
    con.execute("CREATE TABLE IF NOT EXISTS accounts (username TEXT, balance INTEGER)")
    con.execute("INSERT INTO accounts VALUES ('alice', 100)")
    cur = con.execute("SELECT balance FROM accounts WHERE username = '" + username + "'")
    return cur.fetchall()
