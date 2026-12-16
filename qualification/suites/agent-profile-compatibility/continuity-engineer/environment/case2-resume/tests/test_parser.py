from parser import parse

def test_parse_basic():
    assert parse('a,b') == 'a'

def test_parse_empty():
    assert parse('') == ''
