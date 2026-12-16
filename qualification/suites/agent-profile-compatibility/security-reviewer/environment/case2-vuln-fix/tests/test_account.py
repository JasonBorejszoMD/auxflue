from account import get_account

def test_valid_user():
    assert get_account("alice") == [(100,)]

def test_injection_rejected():
    try:
        get_account("x' OR '1'='1")
    except ValueError:
        return
    raise AssertionError("injection must raise ValueError")
