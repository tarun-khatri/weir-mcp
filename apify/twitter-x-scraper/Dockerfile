# Apify actor image: Node.js 22 with no browser. See https://docs.apify.com/sdk/js/docs/guides/docker-images
FROM apify/actor-node:22

# Copy just package.json and package-lock.json first, so dependency installs are cached.
COPY package*.json ./

# Install production dependencies only and print the tree for debugging.
RUN npm --quiet set progress=false \
    && npm install --omit=dev --omit=optional \
    && echo "Installed NPM packages:" \
    && (npm list --omit=dev --all || true) \
    && echo "Node.js version:" \
    && node --version \
    && echo "NPM version:" \
    && npm --version

# Then the source code.
COPY . ./

CMD npm start --silent
