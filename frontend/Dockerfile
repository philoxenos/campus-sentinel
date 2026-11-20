# Stage 1: Build the React application
FROM docker.io/library/node:22-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci || npm install

# Copy source code and build
COPY . .
RUN npm run build

# Stage 2: Serve via Nginx
FROM docker.io/library/nginx:alpine

# Copy custom Nginx configuration for React SPA routing
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy the compiled static files from the builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port 80 for Traefik to route traffic to
EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]