#version 410 core

uniform sampler2D previous_texture;
uniform int frame_number;
uniform int image_width;
uniform int image_height;
out vec4 frag_color;

const float INFINITY = 1.0 / 0.0;
const float PI = 3.1415926535897932385;

//
// Random number code adapted from https://stackoverflow.com/a/17479300
//

// A single iteration of Bob Jenkins' One-At-A-Time hashing algorithm.
uint hash( uint x ) {
    x += ( x << 10u );
    x ^= ( x >>  6u );
    x += ( x <<  3u );
    x ^= ( x >> 11u );
    x += ( x << 15u );
    return x;
}

// Construct a float with half-open range [0:1] using low 23 bits.
// All zeroes yields 0.0, all ones yields the next smallest representable value below 1.0.
float floatConstruct( uint m ) {
    const uint ieeeMantissa = 0x007FFFFFu; // binary32 mantissa bitmask
    const uint ieeeOne      = 0x3F800000u; // 1.0 in IEEE binary32

    m &= ieeeMantissa;                     // Keep only mantissa bits (fractional part)
    m |= ieeeOne;                          // Add fractional part to 1.0

    float  f = uintBitsToFloat( m );       // Range [1:2]
    return f - 1.0;                        // Range [0:1]
}

uint seed = 0;

void random_seed(uint new_seed) {
    seed = new_seed;
}

float random_float() {
    // Returns a random real in [0,1).
    seed = hash(seed);
    return floatConstruct(seed);
}

float random_float(float min, float max) {
    // Returns a random real in [min,max).
    return min + (max - min) * random_float();
}

vec3 random_vec3() {
    return vec3(random_float(), random_float(), random_float());
}

vec3 random_vec3(float min, float max) {
    return vec3(random_float(min, max), random_float(min, max), random_float(min, max));
}

// vec3 random_unit_vector() {
//     while (true) {
//         vec3 p = random_vec3(-1.0, 1.0);
//         float lensq = dot(p, p);
//         if (1e-20 < lensq && lensq <= 1.0) {
//             return p / sqrt(lensq);
//         }
//     }
// }

vec3 random_unit_vector() {
    float theta = random_float(0.0, 2.0 * PI);
    float u = random_float(-1.0, 1.0);
    float r = sqrt(1.0 - u * u);
    return vec3(r * cos(theta), r * sin(theta), u);
}

vec3 random_in_unit_disk() {
    float theta = random_float(0.0, 2.0 * PI);
    float r = sqrt(random_float(0.0, 1.0));
    return vec3(r * cos(theta), r * sin(theta), 0.0);
}

vec3 random_on_hemisphere(vec3 normal) {
    vec3 on_unit_sphere = random_unit_vector();
    if (dot(on_unit_sphere, normal) > 0.0) {
        return on_unit_sphere;
    } else {
        return -on_unit_sphere;
    }
}

vec3 reflect(vec3 v, vec3 n) {
    return v - 2.0 * dot(v, n) * n;
}

vec3 refract(vec3 uv, vec3 n, float etai_over_etat) {
    float cos_theta = min(dot(-uv, n), 1.0);
    vec3 r_out_perp = etai_over_etat * (uv + cos_theta * n);
    vec3 r_out_parallel = -sqrt(abs(1.0 - dot(r_out_perp, r_out_perp))) * n;
    return r_out_perp + r_out_parallel;
}

bool near_zero(vec3 v) {
    // Return true if the vector is close to zero in all dimensions.
    return all(lessThan(v, vec3(1e-8)));
}

struct Interval {
    float min;
    float max;
};

bool surrounds(Interval i, float x) {
    return i.min < x && x < i.max;
}

struct Ray {
    vec3 origin;
    vec3 direction;
};

struct Material {
    uint type;
    vec3 albedo;
    float fuzz;
    // Refractive index in vacuum or air, or the ratio of the material's refractive index over
    // the refractive index of the enclosing media
    float refraction_index;
};

const uint MAT_LAMBERTIAN = 0;
const uint MAT_METAL = 1;
const uint MAT_DIELECTRIC = 2;

Material mat_lambertian(vec3 albedo) {
    Material mat;
    mat.type = MAT_LAMBERTIAN;
    mat.albedo = albedo;
    return mat;
}

Material mat_metal(vec3 albedo, float fuzz) {
    Material mat;
    mat.type = MAT_METAL;
    mat.albedo = albedo;
    mat.fuzz = fuzz;
    return mat;
}

Material mat_dialectric(float refraction_index) {
    Material mat;
    mat.type = MAT_DIELECTRIC;
    mat.refraction_index = refraction_index;
    return mat;
}

struct HitRecord {
    vec3 p;
    vec3 normal;
    Material mat;
    float t;
    bool front_face;
};

void set_face_normal(inout HitRecord rec, Ray r, vec3 outward_normal) {
    // Sets the hit record normal vector.
    // NOTE: the parameter `outward_normal` is assumed to have unit length.

    rec.front_face = dot(r.direction, outward_normal) < 0.0;
    rec.normal = rec.front_face ? outward_normal : -outward_normal;
}

bool scatter_lambertian(Ray r, HitRecord rec, out vec3 attenuation, out Ray scattered) {
    vec3 scatter_direction = rec.normal + random_unit_vector();

    // TODO: is this needed? It causes a line artifact. Try instead making the vector just a little bit longer.
    if (near_zero(scatter_direction)) {
        scatter_direction = rec.normal;
    }

    scattered = Ray(rec.p, scatter_direction);
    attenuation = rec.mat.albedo;
    return true;
}

bool scatter_metal(Ray r, HitRecord rec, out vec3 attenuation, out Ray scattered) {
    vec3 reflected = reflect(r.direction, rec.normal);
    reflected = normalize(reflected) + (rec.mat.fuzz * random_unit_vector());
    scattered = Ray(rec.p, reflected);
    attenuation = rec.mat.albedo;

    // Only scatter if the ray is not reflected back into the surface.
    return dot(scattered.direction, rec.normal) > 0.0;
}

float reflectance(float cosine, float refraction_index) {
    // Use Schlick's approximation for reflectance.
    float r0 = (1.0 - refraction_index) / (1.0 + refraction_index);
    r0 = r0 * r0;
    return r0 + (1.0 - r0) * pow(1.0 - cosine, 5.0);
}

bool scatter_dialectric(Ray r, HitRecord rec, out vec3 attenuation, out Ray scattered) {
    attenuation = vec3(1.0, 1.0, 1.0);
    float ri = rec.front_face ? (1.0 / rec.mat.refraction_index) : rec.mat.refraction_index;

    vec3 unit_direction = normalize(r.direction);
    float cos_theta = min(dot(-unit_direction, rec.normal), 1.0);
    float sin_theta = sqrt(1.0 - cos_theta * cos_theta);

    bool cannot_refract = ri * sin_theta > 1.0;
    vec3 direction;

    if (cannot_refract || reflectance(cos_theta, ri) > random_float()) {
        direction = reflect(unit_direction, rec.normal);
    } else {
        direction = refract(unit_direction, rec.normal, ri);
    }

    scattered = Ray(rec.p, direction);
    return true;
}

bool scatter(Ray r, HitRecord rec, out vec3 attenuation, out Ray scattered) {
    switch (rec.mat.type) {
        case MAT_LAMBERTIAN:
            return scatter_lambertian(r, rec, attenuation, scattered);
        case MAT_METAL:
            return scatter_metal(r, rec, attenuation, scattered);
        case MAT_DIELECTRIC:
            return scatter_dialectric(r, rec, attenuation, scattered);
        default:
            return false;
    }
}

struct Sphere {
    vec3 center;
    float radius;
    Material mat;
};

bool hit_sphere(Sphere s, Ray r, Interval ray_t, out HitRecord rec) {
    vec3 oc = s.center - r.origin;
    float a = dot(r.direction, r.direction);
    float h = dot(r.direction, oc);
    float c = dot(oc, oc) - s.radius * s.radius;

    float discriminant = h * h - a * c;
    if (discriminant < 0.0) {
        return false;
    }

    float sqrtd = sqrt(discriminant);

    // Find the nearest root that lies in the acceptable range
    float root = (h - sqrtd) / a;
    if (!surrounds(ray_t, root)) {
        root = (h + sqrtd) / a;
        if (!surrounds(ray_t, root)) {
            return false;
        }
    }

    rec.t = root;
    rec.p = r.origin + rec.t * r.direction;
    vec3 outward_normal = (rec.p - s.center) / s.radius;
    set_face_normal(rec, r, outward_normal);
    rec.mat = s.mat;

    return true;
}

struct World {
    Sphere spheres[500];
    int sphere_count;
};

bool hit_world(World w, Ray r, Interval ray_t, out HitRecord rec) {
    HitRecord temp_rec;
    bool hit_anything = false;
    float closest_so_far = ray_t.max;

    for (int i = 0; i < w.sphere_count; ++i) {
        if (hit_sphere(w.spheres[i], r, Interval(ray_t.min, closest_so_far), temp_rec)) {
            hit_anything = true;
            closest_so_far = temp_rec.t;
            rec = temp_rec;
        }
    }

    return hit_anything;
}

struct Camera {
    int samples_per_pixel; // Count of random samples per pixel per frame
    int max_depth;         // Maximum number of ray bounces into scene

    float vfov;    // Vertical view angle (field of view)
    vec3 lookfrom; // Point camera is looking from
    vec3 lookat;   // Point camera is looking at
    vec3 vup;      // Camera-relative "up" direction

    float defocus_angle; // Variation angle of rays through each pixel
    float focus_dist;    // Distance from camera lookfrom point to plane of perfect focus

    vec3 center;
    vec3 viewport_bottom_left;
    vec3 pixel_delta_u;
    vec3 pixel_delta_v;
    vec3 defocus_disk_u; // Defocus disk horizontal radius
    vec3 defocus_disk_v; // Defocus disk vertical radius
};

void init_cam(inout Camera cam) {
    cam.center = cam.lookfrom;

    // Determine viewport dimensions.
    float theta = radians(cam.vfov);
    float h = tan(theta / 2.0);
    float viewport_height = 2.0 * h * cam.focus_dist;
    float viewport_width = viewport_height * (float(image_width) / image_height);

    // Calculate the u,v,w unit basis vectors for the camera coordinate frame.
    vec3 w = normalize(cam.lookfrom - cam.lookat);
    vec3 u = normalize(cross(cam.vup, w));
    vec3 v = cross(w, u);

    // Calculate the vectors across the horizontal and down the vertical viewport edges.
    vec3 viewport_u = viewport_width * u;
    vec3 viewport_v = viewport_height * v;

    // Calculate the horizontal and vertical delta vectors from pixel to pixel.
    cam.pixel_delta_u = viewport_u / image_width;
    cam.pixel_delta_v = viewport_v / image_height;

    cam.viewport_bottom_left = cam.center - (cam.focus_dist * w) - viewport_u / 2.0 - viewport_v / 2.0;

    // Calculate the camera defocus disk basis vectors.
    float defocus_radius = cam.focus_dist * tan(radians(cam.defocus_angle / 2.0));
    cam.defocus_disk_u = u * defocus_radius;
    cam.defocus_disk_v = v * defocus_radius;
}

vec2 sample_square() {
    // Returns the vector to a random point in the [-.5,-.5]-[+.5,+.5] unit square.
    return vec2(random_float() - 0.5, random_float() - 0.5);
}

vec3 defocus_disk_sample(Camera cam) {
    // Returns a random point in the camera defocus disk.
    vec3 p = random_in_unit_disk();
    return cam.center + p.x * cam.defocus_disk_u + p.y * cam.defocus_disk_v;
}

Ray get_ray(Camera cam) {
    // Construct a camera ray originating from the defocus disk and directed at a randomly
    // sampled point around the pixel.

    vec2 offset = sample_square();
    vec3 pixel_sample = cam.viewport_bottom_left + (gl_FragCoord.x + offset.x) * cam.pixel_delta_u + (gl_FragCoord.y + offset.y) * cam.pixel_delta_v;

    vec3 ray_origin = (cam.defocus_angle <= 0) ? cam.center : defocus_disk_sample(cam);
    vec3 ray_direction = pixel_sample - ray_origin;

    return Ray(ray_origin, ray_direction);
}

vec3 ray_color(Camera cam, Ray r, World world) {
    HitRecord rec;
    int depth = cam.max_depth;
    vec3 color = vec3(1.0, 1.0, 1.0);

    while (hit_world(world, r, Interval(0.001, INFINITY), rec)) {
        // If we've exceeded the ray bounce limit, no more light is gathered.
        if (depth <= 0) {
            return vec3(0.0, 0.0, 0.0);
        }

        Ray scattered;
        vec3 attenuation;
        if (scatter(r, rec, attenuation, scattered)) {
            r = scattered;
            depth--;
            color *= attenuation;
        } else {
            return vec3(0.0, 0.0, 0.0);
        }
    }

    vec3 unit_direction = normalize(r.direction);
    float a = 0.5 * (unit_direction.y + 1.0);
    color *= mix(vec3(1.0, 1.0, 1.0), vec3(0.5, 0.7, 1.0), a);

    return color;
}

vec3 pixel_color(Camera cam, World world) {
    vec3 pixel_color;
    for (int s = 0; s < cam.samples_per_pixel; ++s) {
        Ray r = get_ray(cam);
        pixel_color += ray_color(cam, r, world);
    }

    return pixel_color / float(cam.samples_per_pixel);
}

void main() {
    World world;

    // Fixed seed for scene generation.
    random_seed(1234);

    world.sphere_count = 0;
    world.spheres[world.sphere_count++] = Sphere(vec3(0, -1000, 0), 1000, mat_lambertian(vec3(0.5, 0.5, 0.5)));

    for (int a = -8; a < 8; a++) {
        for (int b = -5; b < 5; b++) {
            float choose_mat = random_float();
            vec3 center = vec3(a + 0.8 * random_float(), 0.2, b + 0.8 * random_float());

            if (length(center - vec3(4, 0.2, 0)) > 0.9) {
                if (choose_mat < 0.8) {
                    // Diffuse
                    vec3 albedo = random_vec3() * random_vec3();
                    world.spheres[world.sphere_count++] = Sphere(center, 0.2, mat_lambertian(albedo));
                } else if (choose_mat < 0.95) {
                    // Metal
                    vec3 albedo = random_vec3(0.5, 1.0);
                    float fuzz = random_float(0.0, 0.5);
                    world.spheres[world.sphere_count++] = Sphere(center, 0.2, mat_metal(albedo, fuzz));
                } else {
                    // Glass
                    world.spheres[world.sphere_count++] = Sphere(center, 0.2, mat_dialectric(1.5));
                }
            }
        }
    }

    world.spheres[world.sphere_count++] = Sphere(vec3(-4, 1, 0), 1.0, mat_lambertian(vec3(0.4, 0.2, 0.1)));
    world.spheres[world.sphere_count++] = Sphere(vec3(0, 1, 0), 1.0, mat_dialectric(1.5));
    world.spheres[world.sphere_count++] = Sphere(vec3(4, 1, 0), 1.0, mat_metal(vec3(0.7, 0.6, 0.5), 0.0));

    Camera cam;

    cam.samples_per_pixel = 1;
    cam.max_depth = 50;

    cam.vfov = 20;
    cam.lookfrom = vec3(13, 2, 3);
    cam.lookat = vec3(0, 0, 0);
    cam.vup = vec3(0, 1, 0);

    cam.defocus_angle = 0.6;
    cam.focus_dist = 10.0;

    init_cam(cam);

    // Set the random seed based on the current frame number and pixel coordinates.
    random_seed(frame_number ^ hash(floatBitsToUint(gl_FragCoord.x) ^ hash(floatBitsToUint(gl_FragCoord.y))));

    // Mix the current pixel color with the previous frame's pixel color.
    vec3 current_color = pixel_color(cam, world);
    vec3 previous_color = texture(previous_texture, gl_FragCoord.xy / vec2(image_width, image_height)).rgb;
    frag_color = vec4(previous_color + (current_color - previous_color) / float(frame_number), 1.0);
}
