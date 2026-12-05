export const tools = [
 ['compress-image','Images','Compress image','Reduce JPEG or WebP file size.','image'],
 ['resize-image','Images','Resize image','Fit images within a width and height.','image'],
 ['convert-image','Images','Convert image','Convert between PNG, JPEG and WebP.','image'],
 ['crop-image','Images','Crop image','Trim an image using pixel coordinates.','image'],
 ['rotate-image','Images','Rotate image','Rotate clockwise or flip an image.','image'],
 ['clean-image','Images','Remove image metadata','Re-encode images without original EXIF metadata.','image'],
 ['images-to-pdf','PDF','Images to PDF','Turn ordered images into one PDF document.','image'],
 ['csv-to-json','Data','CSV to JSON','Convert a header-based CSV into JSON records.','text'],
 ['json-to-csv','Data','JSON to CSV','Convert flat JSON records into a CSV table.','text'],
 ['deduplicate-csv','Data','Remove duplicate rows','Keep the first occurrence of each identical CSV row.','text'],
 ['clean-csv','Data','Clean CSV','Trim whitespace and remove empty rows.','text'],
 ['format-json','Text','JSON formatter','Validate and format JSON for readability.','text'],
 ['count-words','Text','Word counter','Count words, characters and lines.','text'],
 ['change-case','Text','Change text case','Convert text to uppercase or lowercase.','text'],
 ['extract-summary','Text','Extractive summary','Select important sentences using local word-frequency scoring.','text'],
 ['workflow','Automation','Image workflows','Combine multiple image operations and reuse the recipe.','image']
].map(([id,group,title,description,kind])=>({id,group,title,description,kind}));
export const groups=['Images','PDF','Data','Text','Automation'];
