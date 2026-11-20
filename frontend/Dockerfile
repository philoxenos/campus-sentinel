# Stage 1: Build the React application on host platform (fast, avoids QEMU and musl issues)
FROM --platform=$BUILDPLATFORM node:22-slim AS builder

WORKDIR /app

# Install dependencies (install fresh dependencies matching Debian glibc builder)
COPY package*.json ./
RUN npm install

# Copy source code and build production assets
COPY . .
RUN npm run build

# Stage 2: Serve via Nginx on target architecture
FROM nginx:alpine

# Copy custom Nginx configuration for React SPA routing
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy the compiled static files from the builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port 80 for Traefik to route traffic to
EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]