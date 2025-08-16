cmake_minimum_required(VERSION 3.11)
project(game LANGUAGES C)

add_library(glad glad/src/gl.c)
target_include_directories(glad PUBLIC glad/include)

add_executable(game src/main.c src/fs.c)
set_target_properties(game PROPERTIES
    C_STANDARD 99
    C_STANDARD_REQUIRED ON
    C_EXTENSIONS OFF
)
target_compile_options(game PRIVATE -Wall -Wextra -Wpedantic -Wno-unused-parameter -Wvla)

find_package(glfw3 REQUIRED)
find_package(OpenGL REQUIRED)
target_link_libraries(game PRIVATE glad glfw OpenGL::GL)
