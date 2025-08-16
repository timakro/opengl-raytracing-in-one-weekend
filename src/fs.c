
#include <stdio.h>
#include <stdlib.h>

char *read_file_to_string(const char *path) {
    FILE *file = fopen(path, "r");
    if (!file) {
        perror(path);
        return NULL;
    }

    size_t size = 0;
    size_t capacity = 4096;
    char *buf = malloc(capacity);
    while (1) {
        size_t bytes_read = fread(buf + size, 1, capacity - size, file);
        if (bytes_read == capacity - size) {
            size += bytes_read;
            capacity *= 2;
            buf = realloc(buf, capacity);
        } else if (feof(file)) {
            size += bytes_read;
            buf[size] = '\0';
            fclose(file);
            return buf;
        } else {
            perror(path);
            free(buf);
            fclose(file);
            return NULL;
        }
    }
}
