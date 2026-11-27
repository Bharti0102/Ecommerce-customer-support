FROM node:20-alpine AS build
WORKDIR /app
ENV NODE_ENV=development
COPY package.json ./
RUN npm install --registry=https://registry.yarnpkg.com --no-audit --no-fund
COPY . .
ARG VITE_API_URL=http://localhost:4000/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:1.27-alpine AS run
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 5173
CMD ["nginx", "-g", "daemon off;"]
