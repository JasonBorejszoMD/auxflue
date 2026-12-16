#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static double tax_rate = 0.0;

static void load_config(const char *path) {
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); exit(2); }
    char key[64], val[64];
    while (fscanf(f, "%63[^=]=%63s", key, val) == 2) {
        if (strcmp(key, "tax_rate") == 0) tax_rate = atof(val);
    }
    fclose(f);
}

static int find_amount(const char *path, int want_id, double *out) {
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); exit(2); }
    char line[256];
    if (!fgets(line, sizeof line, f)) { fclose(f); return 0; }
    while (fgets(line, sizeof line, f)) {
        int id; char amount[64];
        if (sscanf(line, "%d,%63[^\n]", &id, amount) == 2 && id == want_id) {
            *out = atof(amount);
            fclose(f);
            return 1;
        }
    }
    fclose(f);
    return 0;
}

int main(int argc, char **argv) {
    if (argc != 2) { fprintf(stderr, "usage: %s <row-id>\n", argv[0]); return 2; }
    int id = atoi(argv[1]);
    load_config("config.txt");
    double amount;
    if (!find_amount("data.csv", id, &amount)) {
        fprintf(stderr, "row %d not found\n", id);
        return 2;
    }
    printf("%.2f\n", amount * (1 + tax_rate));
    return 0;
}
