#!/usr/bin/env node

import {promptForTitleAndTags, writeContent} from './shared-utils.js';

writeContent('post', await promptForTitleAndTags('post'));
