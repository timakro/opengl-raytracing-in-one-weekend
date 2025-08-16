#define GLFW_INCLUDE_NONE
#include "fs.h"
#include <GLFW/glfw3.h>
#include <assert.h>
#include <glad/gl.h>
#include <stdio.h>
#include <stdlib.h>

void error_callback(int error, const char *description) {
    fprintf(stderr, "Error: %s\n", description);
}

static void key_callback(GLFWwindow *window, int key, int scancode, int action,
                         int mods) {
    // Should we use callback or polling for input?
    if (key == GLFW_KEY_ESCAPE && action == GLFW_PRESS) {
        glfwSetWindowShouldClose(window, GLFW_TRUE);
    }
}

// Points for two triangles covering the whole screen
const float POINTS[] = {
    -1.0f, -1.0f, 0.0f, 1.0f, -1.0f, 0.0f, -1.0f, 1.0f, 0.0f,
    1.0f,  -1.0f, 0.0f, 1.0f, 1.0f,  0.0f, -1.0f, 1.0f, 0.0f,
};

const float TEXCOORDS[] = {
    0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 0.0f, 1.0f, 1.0f, 0.0f, 1.0f,
};

GLuint load_shader_from_file(const char *path, GLenum shader_type) {
    const char *source = read_file_to_string(path);
    if (!source) {
        return 0;
    }

    GLuint shader = glCreateShader(shader_type);
    glShaderSource(shader, 1, &source, NULL);
    glCompileShader(shader);
    free((char *)source);

    GLint success;
    glGetShaderiv(shader, GL_COMPILE_STATUS, &success);
    if (!success) {
        char log[2048];
        glGetShaderInfoLog(shader, sizeof(log), NULL, log);
        fprintf(stderr, "Error compiling shader %s:\n%s", path, log);
        glDeleteShader(shader);
        return 0;
    }
    return shader;
}

GLuint create_shader_program(const char *vs_path, const char *fs_path) {
    GLuint vs = load_shader_from_file(vs_path, GL_VERTEX_SHADER);
    GLuint fs = load_shader_from_file(fs_path, GL_FRAGMENT_SHADER);

    GLuint shader_program = glCreateProgram();
    glAttachShader(shader_program, vs);
    glAttachShader(shader_program, fs);
    glLinkProgram(shader_program);

    glDeleteShader(vs);
    glDeleteShader(fs);

    GLint success;
    glGetProgramiv(shader_program, GL_LINK_STATUS, &success);
    if (!success) {
        char log[2048];
        glGetProgramInfoLog(shader_program, sizeof(log), NULL, log);
        fprintf(stderr, "Error linking shader program:\n%s", log);
        glDeleteProgram(shader_program);
        return 0;
    }
    return shader_program;
}

int main(void) {
    glfwSetErrorCallback(error_callback);
    if (!glfwInit()) {
        return EXIT_FAILURE;
    }

    glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 4);
    glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 1);
    glfwWindowHint(GLFW_OPENGL_FORWARD_COMPAT, GL_TRUE);
    glfwWindowHint(GLFW_OPENGL_PROFILE, GLFW_OPENGL_CORE_PROFILE);

    GLFWmonitor *monitor = glfwGetPrimaryMonitor();
    const GLFWvidmode *mode = glfwGetVideoMode(monitor);

    // Match the window system's video mode for borderless fullscreen
    glfwWindowHint(GLFW_RED_BITS, mode->redBits);
    glfwWindowHint(GLFW_GREEN_BITS, mode->greenBits);
    glfwWindowHint(GLFW_BLUE_BITS, mode->blueBits);
    glfwWindowHint(GLFW_REFRESH_RATE, mode->refreshRate);

    // Disable auto iconification when the window loses focus
    glfwWindowHint(GLFW_AUTO_ICONIFY, GLFW_FALSE);

    GLFWwindow *window = glfwCreateWindow(mode->width, mode->height,
                                          "Hello World", monitor, NULL);
    if (!window) {
        glfwTerminate();
        return EXIT_FAILURE;
    }
    glfwMakeContextCurrent(window);

    int version = gladLoadGL(glfwGetProcAddress);
    if (version == 0) {
        fprintf(stderr, "Failed to initialize OpenGL context\n");
        return EXIT_FAILURE;
    }
    printf("Loaded OpenGL %d.%d\n", GLAD_VERSION_MAJOR(version),
           GLAD_VERSION_MINOR(version));

    printf("Renderer: %s.\n", glGetString(GL_RENDERER));
    printf("OpenGL version supported %s.\n", glGetString(GL_VERSION));

    // glfwSwapInterval(1); // Enable vsync
    glfwSetKeyCallback(window, key_callback);

    GLuint vbo = 0;
    glGenBuffers(1, &vbo);
    glBindBuffer(GL_ARRAY_BUFFER, vbo);
    glBufferData(GL_ARRAY_BUFFER, 18 * sizeof(float), POINTS, GL_STATIC_DRAW);

    GLuint tex_vbo = 0;
    glGenBuffers(1, &tex_vbo);
    glBindBuffer(GL_ARRAY_BUFFER, tex_vbo);
    glBufferData(GL_ARRAY_BUFFER, 12 * sizeof(float), TEXCOORDS,
                 GL_STATIC_DRAW);

    GLuint vao = 0;
    glGenVertexArrays(1, &vao);
    glBindVertexArray(vao);
    glEnableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, vbo);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 0, NULL);
    glEnableVertexAttribArray(1);
    glBindBuffer(GL_ARRAY_BUFFER, tex_vbo);
    glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 0, NULL);

    GLuint current_texture = 0;
    glGenTextures(1, &current_texture);
    glBindTexture(GL_TEXTURE_2D, current_texture);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB32F, mode->width, mode->height, 0,
                 GL_RGB, GL_FLOAT, NULL);

    GLuint previous_texture = 0;
    glGenTextures(1, &previous_texture);
    glBindTexture(GL_TEXTURE_2D, previous_texture);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB32F, mode->width, mode->height, 0,
                 GL_RGB, GL_FLOAT, NULL);

    GLuint fbo = 0;
    glGenFramebuffers(1, &fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, fbo);

    GLuint raytracing_shader =
        create_shader_program("../raytracer.vert", "../raytracer.frag");

    int previous_texture_loc =
        glGetUniformLocation(raytracing_shader, "previous_texture");
    int frame_number_loc =
        glGetUniformLocation(raytracing_shader, "frame_number");
    int image_width_loc =
        glGetUniformLocation(raytracing_shader, "image_width");
    int image_height_loc =
        glGetUniformLocation(raytracing_shader, "image_height");
    assert(previous_texture_loc != -1);
    assert(frame_number_loc != -1);
    assert(image_width_loc != -1);
    assert(image_height_loc != -1);

    GLuint blit_shader = create_shader_program("../blit.vert", "../blit.frag");

    int texture_loc = glGetUniformLocation(blit_shader, "u_texture");
    assert(texture_loc != -1);

    // TODO: culling
    // glEnable(GL_CULL_FACE); // cull face
    // glCullFace(GL_BACK);    // cull back face
    // glFrontFace(GL_CW);     // GL_CCW for counter clock-wise

    glClearColor(0.1f, 0.1f, 0.1f, 1.0f);
    int frame_number = 1;

    while (!glfwWindowShouldClose(window)) {
        // TODO: Handle window resizing
        // glfwGetWindowSize(window, &win_w, &win_h);
        // // Update the viewport (drawing area) to fill the window dimensions.
        // glViewport(0, 0, win_w, win_h);

        // Render to the framebuffer
        glBindFramebuffer(GL_FRAMEBUFFER, fbo);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0,
                               GL_TEXTURE_2D, current_texture, 0);
        glClear(GL_COLOR_BUFFER_BIT);
        glUseProgram(raytracing_shader);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, previous_texture);
        glUniform1i(previous_texture_loc, 0);
        glUniform1i(frame_number_loc, frame_number);
        glUniform1i(image_width_loc, mode->width);
        glUniform1i(image_height_loc, mode->height);
        glBindVertexArray(vao);
        glDrawArrays(GL_TRIANGLES, 0, 6);

        // Render to the screen
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
        glClear(GL_COLOR_BUFFER_BIT);
        glUseProgram(blit_shader);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, current_texture);
        glUniform1i(texture_loc, 0);
        glBindVertexArray(vao);
        glDrawArrays(GL_TRIANGLES, 0, 6);

        glfwSwapBuffers(window);

        // Swap the textures for the next frame
        GLuint temp = current_texture;
        current_texture = previous_texture;
        previous_texture = temp;

        frame_number++;

        glfwPollEvents();

        if (glfwGetKey(window, GLFW_KEY_R)) {
            glDeleteProgram(raytracing_shader);
            raytracing_shader =
                create_shader_program("../raytracer.vert", "../raytracer.frag");
            frame_number = 1;
        }
    }

    glfwTerminate();
    return EXIT_SUCCESS;
}
