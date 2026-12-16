CC ?= cc

invoice: main.c
	$(CC) -O2 -o invoice main.c

test: invoice
	./tests/test.sh

.PHONY: test
